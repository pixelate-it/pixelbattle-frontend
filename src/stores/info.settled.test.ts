import { describe, expect, it, vi, beforeEach } from "vitest";
import { useInfoStore } from "./info";
import { AppFetch } from "@classes";
import type { GameInfo } from "@interfaces";

/**
 * The signal that stops two things guessing at the canvas' window.
 *
 * `info` being null means "not asked yet", but `canvasCorner(null)` answers
 * the origin - right for a season that never moved, and wrong by the whole
 * expansion for one that did. `<Place>` mounts from its own effect and races
 * `bootstrap()`, so the camera aimed a shared link against the wrong corner
 * whenever the info request lost, and a stencil drew at the origin and then
 * jumped.
 */
describe("useInfoStore.whenSettled", () => {
    beforeEach(() => {
        useInfoStore.setState({ info: null, isLoading: false, error: null });
    });

    const info = () =>
        ({
            id: "1",
            canvas: { width: 8, height: 8, minX: -4, minY: -4 },
            modes: [],
        }) as unknown as GameInfo;

    it("resolves once a fetch has landed", async () => {
        vi.spyOn(AppFetch, "info").mockResolvedValue(info() as never);

        let settled = false;
        void useInfoStore
            .getState()
            .whenSettled()
            .then(() => (settled = true));

        await useInfoStore.getState().fetchInfo(true);
        await Promise.resolve();

        expect(settled).toBe(true);
    });

    /* Settled, not succeeded: a backend that is down should cost a wrong frame
     * rather than a canvas that never appears at all. */
    it("resolves when the fetch fails, too", async () => {
        vi.spyOn(AppFetch, "info").mockRejectedValue(new Error("down"));

        await expect(useInfoStore.getState().fetchInfo(true)).rejects.toThrow();
        await expect(
            useInfoStore.getState().whenSettled(),
        ).resolves.toBeUndefined();
    });

    /* The socket's GameState arrives through setInfo and never touches
     * fetchInfo, so a caller could otherwise wait on a request nobody makes. */
    it("resolves when the window arrives by another route", async () => {
        useInfoStore.getState().setInfo(info());

        await expect(
            useInfoStore.getState().whenSettled(),
        ).resolves.toBeUndefined();
    });
});
