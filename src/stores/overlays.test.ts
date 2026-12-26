import { beforeEach, describe, expect, it, vi } from "vitest";
import { Point } from "@classes/Point";

/* The suite's own idb, rather than the shared in-memory one from test-setup:
 * these tests are about what is written back, so they need to read it. */
const idb = vi.hoisted(() => new Map<string, any>());
/** Stencil names whose blob is to fail decoding, for the drop path. */
const unreadable = vi.hoisted(() => new Set<string>());

vi.mock("idb-keyval", () => ({
    createStore: () => null,
    get: async (key: string) => idb.get(key),
    set: async (key: string, value: unknown) => {
        idb.set(key, value);
    },
    del: async (key: string) => {
        idb.delete(key);
    },
}));

vi.mock("@classes/AppOverlay", async (importOriginal) => {
    const { Point } = await import("@classes/Point");

    /* Stands in for AppOverlay, whose real fromJSON decodes a Blob through
     * createImageBitmap - which jsdom has not got. All these tests need from it
     * is that it is a class instance with methods, since the bug was the store
     * holding the plain objects idb hands back instead of one of these. */
    class FakeOverlay {
        constructor(
            public image: unknown,
            public imageName: string,
            public position: Point,
            public blob: Blob,
            public opacity = 100,
        ) {}

        toJSON() {
            return {
                imageName: this.imageName,
                position: this.position,
                opacity: this.opacity,
                blob: this.blob,
            };
        }

        static async fromJSON(v: any) {
            if (unreadable.has(v.imageName))
                throw new Error(`cannot decode ${v.imageName}`);

            return new FakeOverlay(
                { size: new Point(4, 4) },
                v.imageName,
                new Point(v.position.x, v.position.y),
                v.blob,
                v.opacity,
            );
        }
    }

    return {
        ...(await importOriginal<object>()),
        AppOverlay: FakeOverlay,
    };
});

const { useOverlayStore, OverlayViewMode, OVERLAY_STORE_VERSION } =
    await import("./overlays");
const { useInfoStore } = await import("./info");
const { AppOverlay } = await import("@classes/AppOverlay");

function stored(imageName: string, x = 0, y = 0) {
    return { imageName, position: { x, y }, opacity: 100, blob: new Blob() };
}

/**
 * A decoded stencil, which is what the store holds - `AppOverlay` here is the
 * mock above.
 *
 * A test that only cares how many stencils there are still has to build real
 * ones: the store is persisted, so every `setState` runs the whole list
 * through `toJSON()`, and a plain object throws there rather than in the test.
 * `image` is left unset because nothing on this path reads it.
 */
function decoded(imageName: string) {
    return new AppOverlay(
        null as never,
        imageName,
        new Point(0, 0),
        new Blob(),
    );
}

function seed(
    version: number,
    overlays: ReturnType<typeof stored>[],
    current = 0,
) {
    idb.set("overlays", {
        version,
        state: { overlays, current, viewMode: 0 },
    });
}

/** Lets persist's own async setItem land before the payload is read back. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function names() {
    return useOverlayStore.getState().overlays.map((o) => o.imageName);
}

describe("overlay persistence", () => {
    beforeEach(async () => {
        vi.restoreAllMocks();
        unreadable.clear();
        useInfoStore.setState({ info: null } as never);

        useOverlayStore.setState({
            overlays: [],
            current: -1,
            viewMode: 0,
            draggingMode: false,
        });
        // the reset above schedules a write of its own; let it land, then
        // clear, so a seed is never racing it.
        await settle();
        idb.clear();
    });

    it("publishes decoded overlays rather than what idb returned", async () => {
        seed(OVERLAY_STORE_VERSION, [stored("a.png", 1, 2), stored("b.png")]);

        await useOverlayStore.persist.rehydrate();

        const { overlays } = useOverlayStore.getState();
        expect(names()).toEqual(["a.png", "b.png"]);

        /* The distinction the whole fix turns on. A plain object out of storage
         * has neither, and both are reached in ordinary use: toJSON on every
         * write, getPixel from pickColorAt on every hover. */
        for (const overlay of overlays) {
            expect(typeof overlay.toJSON).toBe("function");
            expect(overlay.position).toBeInstanceOf(Point);
        }
    });

    /* The reported failure. Decoding used to happen in onRehydrateStorage,
     * which zustand does not await - so the store went live holding plain
     * objects, and the first thing the player did reached setItem and threw
     * "o.toJSON is not a function", losing the write. Reachable by hand from
     * the overlay panel for as long as the decode took. */
    it("keeps a write made straight after hydration", async () => {
        seed(OVERLAY_STORE_VERSION, [stored("a.png"), stored("b.png")]);

        await useOverlayStore.persist.rehydrate();
        useOverlayStore.getState().removeImage();
        await settle();

        expect(names()).toEqual(["b.png"]);
        expect(idb.get("overlays").state.overlays).toHaveLength(1);
    });

    /* A migration made that race a certainty rather than a likelihood: persist
     * calls setItem() itself the moment it has migrated, which is before the
     * rehydration callback runs at all. The throw then rejected the whole
     * hydration, so the overlays were never decoded and every later write threw
     * too - stuck until storage was cleared by hand. */
    it("survives a migration, which used to write before decoding", async () => {
        seed(1, [stored("a.png", 10, 20)]);
        // The migration now waits on the canvas origin (see below) - not
        // what this test is about, so give it one straight away.
        useInfoStore.setState({ info: {} as never });

        await useOverlayStore.persist.rehydrate();
        await settle();

        const saved = idb.get("overlays");
        expect(saved.version).toBe(OVERLAY_STORE_VERSION);
        expect(saved.state.overlays).toHaveLength(1);
        expect(names()).toEqual(["a.png"]);
    });

    it("migrates a v1 position to a coordinate and leaves it a Point", async () => {
        /* A canvas that has grown left and up by 5 and 7: a stencil stored at
         * render (10, 20) is on the pixel at (5, 13). */
        useInfoStore.setState({
            info: { canvas: { minX: -5, minY: -7 } },
        } as never);
        seed(1, [stored("a.png", 10, 20)]);

        await useOverlayStore.persist.rehydrate();

        const [overlay] = useOverlayStore.getState().overlays;
        expect([overlay.position.x, overlay.position.y]).toEqual([5, 13]);
        /* Assigning the converted coordinate over the Point - as this used to,
         * back when it ran against a plain object - left every later clone()
         * and set() on it throwing, which is most of the drag path. */
        expect(overlay.position).toBeInstanceOf(Point);
        expect(typeof overlay.position.clone).toBe("function");
    });

    it("drops a stencil that no longer decodes and keeps the rest", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        unreadable.add("broken.png");
        seed(
            OVERLAY_STORE_VERSION,
            [stored("a.png"), stored("broken.png"), stored("c.png")],
            2,
        );

        await useOverlayStore.persist.rehydrate();

        expect(names()).toEqual(["a.png", "c.png"]);
        // `current` pointed at the third of three; two survive, so it clamps
        // rather than naming a stencil that is not there.
        expect(useOverlayStore.getState().current).toBe(1);
    });

    /* A fresh module instance (vi.resetModules()) rather than the shared one
     * this file imports at the top - `useInfoStore`'s `whenSettled()` is
     * resolved permanently by the first thing that settles it anywhere in
     * this file, so re-using the shared store could not tell "waited for the
     * origin" apart from "the promise happened to already be resolved". */
    it("waits for the canvas origin before computing a v1 migration's corner, rather than guessing zero", async () => {
        vi.resetModules();
        const { useOverlayStore: freshOverlays } = await import("./overlays");
        const { useInfoStore: freshInfo } = await import("./info");
        // The same fresh module graph the store just imported.
        const { AppFetch: freshFetch } = await import("@classes/AppFetch");

        seed(1, [stored("a.png", 10, 20)]);

        const rehydrate = freshOverlays.persist.rehydrate();

        // Long enough that getItem's own multi-hop decode (get(), then
        // Promise.allSettled over each stencil's async fromJSON) has
        // definitely resolved and handed off to migrate - a couple of
        // microtask ticks was not: it let a synchronous, un-fixed migrate
        // run and read the corner before this test ever got to fetchInfo(),
        // passing by accident regardless of the fix.
        for (let i = 0; i < 5; i++) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }

        // The origin arrives late, the way bootstrap()'s fetchInfo() does.
        vi.spyOn(freshFetch, "info").mockResolvedValue({
            canvas: { minX: -5, minY: -7 },
        } as never);
        await freshInfo.getState().fetchInfo();

        await rehydrate;

        const [overlay] = freshOverlays.getState().overlays;
        expect([overlay.position.x, overlay.position.y]).toEqual([5, 13]);
    });
});

describe("cycleImage", () => {
    beforeEach(() => {
        useOverlayStore.setState({
            overlays: [decoded("a.png"), decoded("b.png"), decoded("c.png")],
            current: 0,
        });
    });

    it("steps to the next stencil", () => {
        useOverlayStore.getState().cycleImage();
        expect(useOverlayStore.getState().current).toBe(1);
    });

    /* The difference from `nextImage`, which stops: a keybind is a cycle, and
       a player leaning on it to compare two stencils should not have to notice
       which end of the list they are at. */
    it("wraps round at the end", () => {
        useOverlayStore.setState({ current: 2 });
        useOverlayStore.getState().cycleImage();

        expect(useOverlayStore.getState().current).toBe(0);
    });

    /* `current` is -1 with nothing loaded, and 0 would name a stencil that is
       not there. */
    it("does nothing without stencils", () => {
        useOverlayStore.setState({ overlays: [], current: -1 });
        useOverlayStore.getState().cycleImage();

        expect(useOverlayStore.getState().current).toBe(-1);
    });
});

describe("pickUp", () => {
    beforeEach(() => {
        useOverlayStore.setState({
            overlays: [decoded("a.png"), decoded("b.png")],
            current: 0,
            draggingMode: false,
        });
    });

    it("selects the stencil and enters dragging mode in one write", () => {
        useOverlayStore.getState().pickUp(1);

        const state = useOverlayStore.getState();
        expect(state.current).toBe(1);
        expect(state.draggingMode).toBe(true);
        expect([state.oldPosition.x, state.oldPosition.y]).toEqual([
            state.overlays[1].position.x,
            state.overlays[1].position.y,
        ]);
    });

    /* Unlike toggleDraggingMode, which flips whatever is already current -
       calling that instead after switching `current` would, whenever a drag
       was already in progress, turn it off rather than hand it to the
       stencil that was actually pressed. */
    it("turns dragging on even if another stencil was already mid-drag", () => {
        useOverlayStore.setState({ current: 0, draggingMode: true });

        useOverlayStore.getState().pickUp(1);

        expect(useOverlayStore.getState().draggingMode).toBe(true);
    });

    it("does nothing for an index with no stencil", () => {
        useOverlayStore.getState().pickUp(5);

        const state = useOverlayStore.getState();
        expect(state.current).toBe(0);
        expect(state.draggingMode).toBe(false);
    });
});

describe("toggleVisible", () => {
    beforeEach(() => {
        useOverlayStore.setState({
            viewMode: OverlayViewMode.Single,
            lastViewMode: OverlayViewMode.Single,
        });
    });

    it("hides the stencils and brings them back the way they were", () => {
        useOverlayStore.setState({ viewMode: OverlayViewMode.All });

        useOverlayStore.getState().toggleVisible();
        expect(useOverlayStore.getState().viewMode).toBe(
            OverlayViewMode.Nothing,
        );

        /* Back to All, not to a fixed mode: someone showing one stencil out of
           six on purpose should not get the other five back. */
        useOverlayStore.getState().toggleVisible();
        expect(useOverlayStore.getState().viewMode).toBe(OverlayViewMode.All);
    });
});
