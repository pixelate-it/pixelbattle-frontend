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

describe("useTerritoriesStore visibility", () => {
    it("shows, hides and toggles the layer", () => {
        useTerritoriesStore.setState({ visible: false });

        useTerritoriesStore.getState().show();
        expect(useTerritoriesStore.getState().visible).toBe(true);

        // Showing twice is still shown - not a toggle.
        useTerritoriesStore.getState().show();
        expect(useTerritoriesStore.getState().visible).toBe(true);

        useTerritoriesStore.getState().hide();
        expect(useTerritoriesStore.getState().visible).toBe(false);
    });
});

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

    /* The layer lives on the socket's updates; only the standings poll. */
    it("loads once for the layer and polls only for the panel", async () => {
        const layer = useTerritoriesStore.getState().watch({ poll: false });

        await vi.advanceTimersByTimeAsync(period * 3);
        expect(AppFetch.territories).toHaveBeenCalledTimes(1);

        const panel = useTerritoriesStore.getState().watch({ poll: true });

        await vi.advanceTimersByTimeAsync(period);
        // Not reloaded on the second watch, then one per tick.
        expect(AppFetch.territories).toHaveBeenCalledTimes(2);

        panel();
        await vi.advanceTimersByTimeAsync(period * 3);
        expect(AppFetch.territories).toHaveBeenCalledTimes(2);

        layer();
    });

    /* An effect cleanup can run twice; a second release must not stop a poll
     * someone else is still watching. */
    it("ignores a release called twice", async () => {
        const first = useTerritoriesStore.getState().watch({ poll: true });
        const second = useTerritoriesStore.getState().watch({ poll: true });

        first();
        first();

        await vi.advanceTimersByTimeAsync(period);
        expect(AppFetch.territories).toHaveBeenCalledTimes(2);

        second();
    });

    /* Kept, the next watcher was first shown whatever the map was when
     * everybody stopped looking - last season's, possibly. */
    it("drops the map when the last watcher leaves", async () => {
        const release = useTerritoriesStore.getState().watch({ poll: false });
        await vi.advanceTimersByTimeAsync(0);
        expect(useTerritoriesStore.getState().map).toBe(map);

        release();
        expect(useTerritoriesStore.getState().map).toBeNull();
    });

    it("applies a socket update and fetches for a tag it does not know", async () => {
        const release = useTerritoriesStore.getState().watch({ poll: false });
        await vi.advanceTimersByTimeAsync(0);

        useTerritoriesStore.getState().applyUpdate({
            sampledAt: 5000,
            changed: [{ x: 1, y: 2, holder: "9" }],
        });

        const state = useTerritoriesStore.getState();
        expect(state.map!.sampledAt).toBe(5000);
        expect(state.index!.sectorAt({ x: 64, y: 128 })?.holder).toBe("9");
        // "9" has no name here yet.
        expect(AppFetch.territories).toHaveBeenCalledTimes(2);

        release();
    });

    it("reloads on a resync only while somebody watches", async () => {
        useTerritoriesStore.getState().resync();
        expect(AppFetch.territories).not.toHaveBeenCalled();

        const release = useTerritoriesStore.getState().watch({ poll: false });
        await vi.advanceTimersByTimeAsync(0);

        useTerritoriesStore.getState().resync();
        expect(AppFetch.territories).toHaveBeenCalledTimes(2);

        release();
    });

    it("keeps the last map when a poll fails", async () => {
        const release = useTerritoriesStore.getState().watch({ poll: true });
        await vi.advanceTimersByTimeAsync(0);

        vi.spyOn(AppFetch, "territories").mockRejectedValue(new Error("down"));
        await vi.advanceTimersByTimeAsync(period);

        expect(useTerritoriesStore.getState().map).toBe(map);
        expect(useTerritoriesStore.getState().error).toBe(true);

        release();
    });
});
