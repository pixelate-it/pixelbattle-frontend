import { describe, it, expect, vi, beforeEach } from "vitest";
import { Point } from "pixi.js";
import type { FederatedPointerEvent } from "pixi.js";
import type { Viewport } from "pixi-viewport";

// jsdom has no IndexedDB, and the overlay store persists on every setState -
// stand in the same way src/stores/overlays.test.ts does.
vi.mock("idb-keyval", () => ({
    createStore: () => null,
    get: async () => undefined,
    set: async () => {},
    del: async () => {},
}));

vi.mock("./OverlaySprite", async () => {
    const { Container } = await import("pixi.js");
    class FakeOverlaySprite extends Container {
        hide = vi.fn();
        show = vi.fn();
    }
    return { OverlaySprite: FakeOverlaySprite };
});

vi.mock("./OverlayButtonsGroup", async () => {
    const { Container } = await import("pixi.js");
    class FakeButtonsGroup extends Container {}
    return { OverlayButtonsGroup: FakeButtonsGroup };
});

vi.mock("./OverlayDragAvatar", async () => {
    const { Container } = await import("pixi.js");
    class FakeDragAvatar extends Container {
        resize = vi.fn();
    }
    return { OverlayDragAvatar: FakeDragAvatar };
});

const { PlaceOverlay } = await import("./index");
const { useOverlayStore, useInfoStore, usePickerStore, OverlayViewMode } =
    await import("@stores");

function fakeViewport() {
    return {
        plugins: { pause: vi.fn(), resume: vi.fn() },
    } as unknown as Viewport;
}

function pointerEvent(x: number, y: number) {
    return {
        getLocalPosition: () => new Point(x, y),
    } as unknown as FederatedPointerEvent;
}

describe("PlaceOverlay - resync during a drag", () => {
    beforeEach(() => {
        usePickerStore.setState({
            isEnabled: { color: false, profile: false, lock: false },
        });
        useInfoStore.setState({
            info: { canvas: { minX: 0, minY: 0 } },
        } as never);
        useOverlayStore.setState({
            overlays: [
                {
                    position: new Point(10, 10),
                    opacity: 100,
                    image: { size: new Point(20, 20) },
                    // The store persists on every setState - a plain fixture
                    // object needs this or setItem's toJSON() call rejects
                    // unhandled.
                    toJSON: () => ({}),
                } as never,
            ],
            current: 0,
            draggingMode: true,
            viewMode: OverlayViewMode.Single,
        } as never);
    });

    it("does not snap mid-drag when the canvas origin changes, and commits the drag's own movement under the new corner", () => {
        const overlay = new PlaceOverlay(0, fakeViewport());

        // Placed at its stored (10, 10) canonical position under a zero
        // corner - render and canonical coincide.
        expect([overlay.x, overlay.y]).toEqual([10, 10]);

        overlay.emit("pointerdown", pointerEvent(15, 12));
        overlay.emit("globalpointermove", pointerEvent(25, 20));

        expect([overlay.x, overlay.y]).toEqual([20, 18]);

        /* An expansion lands mid-drag - the useInfoStore subscriber used to
         * snap `this.position` back to the stencil's last *committed*
         * position (still (10, 10)) converted through the new corner,
         * discarding the drag's own movement so far. */
        useInfoStore.setState({
            info: { canvas: { minX: -5, minY: -7 } },
        } as never);

        expect([overlay.x, overlay.y]).toEqual([20, 18]);

        overlay.emit("pointerup", pointerEvent(25, 20));

        // fromRender((20, 18), (-5, -7)) = (15, 11) - exactly where the
        // pointer moved it, read against the corner current at drop time.
        const [committed] = useOverlayStore.getState().overlays;
        expect([committed.position.x, committed.position.y]).toEqual([
            15, 11,
        ]);
    });
});
