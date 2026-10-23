import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppFetch } from "@classes";
import type { TerritoryMap } from "@interfaces";
import { config } from "@config";
import { useTerritoriesStore } from "./territories";

const map: TerritoryMap = {
    game: "1",
    running: true,
    sectorSize: 64,
    maturityMs: 600_000,
    holdShare: 0.3,
    transferClosesAt: null,
    sampledAt: null,
    sectors: [],
    scores: [],
    tags: [],
};

describe("useTerritoriesStore.watch", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.restoreAllMocks();
        vi.spyOn(AppFetch, "territories").mockResolvedValue(map);
        useTerritoriesStore.setState({
            map: null,
            index: null,
            isLoading: false,
            error: false,
        });
    });

    afterEach(() => vi.useRealTimers());

    const period = config.time.update.territories;

    it("polls while anyone watches, once however many do", async () => {
        const layer = useTerritoriesStore.getState().watch();
        const panel = useTerritoriesStore.getState().watch();

        await vi.advanceTimersByTimeAsync(period);

        // One fetch on the first watch, one per tick - not one per watcher.
        expect(AppFetch.territories).toHaveBeenCalledTimes(2);
        expect(useTerritoriesStore.getState().map).toBe(map);

        layer();
        await vi.advanceTimersByTimeAsync(period);
        expect(AppFetch.territories).toHaveBeenCalledTimes(3);

        panel();
        await vi.advanceTimersByTimeAsync(period * 3);
        expect(AppFetch.territories).toHaveBeenCalledTimes(3);
    });

    /* An effect cleanup can run twice; a second release must not stop a poll
     * someone else is still watching. */
    it("ignores a release called twice", async () => {
        const first = useTerritoriesStore.getState().watch();
        const second = useTerritoriesStore.getState().watch();

        first();
        first();

        await vi.advanceTimersByTimeAsync(period);
        expect(AppFetch.territories).toHaveBeenCalledTimes(2);

        second();
    });

    it("keeps the last map when a poll fails", async () => {
        const release = useTerritoriesStore.getState().watch();
        await vi.advanceTimersByTimeAsync(0);

        vi.spyOn(AppFetch, "territories").mockRejectedValue(new Error("down"));
        await vi.advanceTimersByTimeAsync(period);

        expect(useTerritoriesStore.getState().map).toBe(map);
        expect(useTerritoriesStore.getState().error).toBe(true);

        release();
    });
});
