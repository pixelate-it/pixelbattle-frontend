import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* The store reaches for the network and for a canvas; neither exists here, and
 * neither is what these tests are about. What is: whether a reload that the
 * server refused leaves the page saying it succeeded, and whether a reload
 * that has to cover a moment waits for a snapshot that does.
 *
 * `/pixels.png` is rate limited - a budget ordinary use spends, since the
 * socket refetches on every subscription and each trip in and out of history
 * refetches too. */
const snapshot = vi.fn();

vi.mock("@classes/AppFetch", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    AppFetch: {
        snapshot: (...args: unknown[]) => snapshot(...args),
    },
}));

vi.mock("@classes/AppImage", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    AppImage: {
        fromImage: (image: { width: number; height: number }) => ({
            size: { x: image.width, y: image.height },
            update: vi.fn(),
        }),
        placeholder: async () => ({ size: { x: 0, y: 0 }, update: vi.fn() }),
    },
}));

vi.mock("@place-internal", () => ({ PlaceContainer: class {} }));

const { usePlaceStore } = await import("./place");

const frame = { width: 10, height: 10 } as HTMLImageElement;

/** A snapshot response, complete up to `currentAt` (server clock). */
const taken = (currentAt: number | null = null) => ({
    image: frame,
    currentAt,
});

/** An AppImage stand-in already on screen, so the reload path is taken. */
function displayed() {
    return {
        size: { x: 10, y: 10 },
        update: vi.fn().mockReturnThis(),
        beginJournal: vi.fn(),
        endJournal: vi.fn(),
    } as never;
}

describe("fetchImage", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        snapshot.mockReset();
        usePlaceStore.setState({ image: displayed() });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("reports the live canvas as shown once it lands", async () => {
        snapshot.mockResolvedValue(taken());

        await expect(usePlaceStore.getState().fetchImage()).resolves.toBe(true);
    });

    it("retries a refused snapshot rather than giving up on the first error", async () => {
        snapshot
            .mockRejectedValueOnce(new Error("429"))
            .mockResolvedValueOnce(taken());

        const shown = usePlaceStore.getState().fetchImage();
        await vi.runAllTimersAsync();

        expect(await shown).toBe(true);
        expect(snapshot).toHaveBeenCalledTimes(2);
    });

    /* The answer leaving time travel needs: false means the canvas is still
     * showing whatever it was showing - the past, under a readout that has
     * already gone back to "Сейчас" - rather than merely something stale. */
    it("answers false when every attempt is refused", async () => {
        snapshot.mockRejectedValue(new Error("429"));

        const shown = usePlaceStore.getState().fetchImage();
        await vi.runAllTimersAsync();

        expect(await shown).toBe(false);
    });

    /* A snapshot rendered before the socket subscribed misses whatever was
     * published in between - in neither it nor the stream. */
    it("retakes a snapshot older than the moment it has to cover", async () => {
        snapshot
            .mockResolvedValueOnce(taken(1_000))
            .mockResolvedValueOnce(taken(1_500))
            .mockResolvedValueOnce(taken(2_000));

        const shown = usePlaceStore
            .getState()
            .fetchImage({ notBefore: 2_000 });
        await vi.runAllTimersAsync();

        expect(await shown).toBe(true);
        expect(snapshot).toHaveBeenCalledTimes(3);
    });

    it("takes a snapshot that cannot say how current it is at its word", async () => {
        snapshot.mockResolvedValue(taken(null));

        const shown = usePlaceStore
            .getState()
            .fetchImage({ notBefore: 9_000_000 });
        await vi.runAllTimersAsync();

        expect(await shown).toBe(true);
        expect(snapshot).toHaveBeenCalledTimes(1);
    });
});
