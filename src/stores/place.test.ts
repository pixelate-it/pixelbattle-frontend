import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* The store reaches for the network and for a canvas; neither exists here, and
 * neither is what these tests are about. What is: whether a reload that the
 * server refused leaves the page saying it succeeded.
 *
 * `/pixels.png` allows three requests per three seconds - a budget ordinary
 * use spends, since the socket refetches on every open and each trip in and
 * out of history refetches too - and a 429 reaches an <img> as a load error. */
const pixels = vi.fn();

vi.mock("@classes/AppFetch", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    AppFetch: {
        pixels: (...args: unknown[]) => pixels(...args),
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
        pixels.mockReset();
        usePlaceStore.setState({ image: displayed() });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("reports the live canvas as shown once it lands", async () => {
        pixels.mockResolvedValue(frame);

        await expect(usePlaceStore.getState().fetchImage()).resolves.toBe(true);
    });

    it("retries a refused snapshot rather than giving up on the first error", async () => {
        pixels
            .mockRejectedValueOnce(new Error("429"))
            .mockResolvedValueOnce(frame);

        const shown = usePlaceStore.getState().fetchImage();
        await vi.runAllTimersAsync();

        expect(await shown).toBe(true);
        expect(pixels).toHaveBeenCalledTimes(2);
    });

    /* The answer leaving time travel needs: false means the canvas is still
     * showing whatever it was showing - the past, under a readout that has
     * already gone back to "Сейчас" - rather than merely something stale. */
    it("answers false when every attempt is refused", async () => {
        pixels.mockRejectedValue(new Error("429"));

        const shown = usePlaceStore.getState().fetchImage();
        await vi.runAllTimersAsync();

        expect(await shown).toBe(false);
    });
});
