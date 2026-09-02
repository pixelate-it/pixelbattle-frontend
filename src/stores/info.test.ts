import { describe, it, expect, vi, beforeEach } from "vitest";
import { useInfoStore } from "./info";
import { AppFetch } from "@classes";
import type { GameInfo } from "@interfaces";

function info(overrides: Partial<GameInfo> = {}) {
    return {
        id: "1",
        canvas: { width: 8, height: 8, minX: 0, minY: 0 },
        modes: [],
        ...overrides,
    } as unknown as GameInfo;
}

describe("useInfoStore.fetchInfo", () => {
    beforeEach(() => {
        useInfoStore.setState({ info: null, isLoading: false, error: null });
        vi.restoreAllMocks();
    });

    /* usePlaceStore.fetchImage() has the same guard for the same reason: two
     * callers with nothing cached yet (bootstrap()'s own fetch racing a
     * direct admin-panel fetchInfo(true), say) fired independent requests,
     * and whichever response landed second won regardless of which was
     * actually sent first. */
    it("dedupes concurrent calls into a single request", async () => {
        let resolveFetch: (value: GameInfo) => void = () => {};
        vi.spyOn(AppFetch, "info").mockReturnValue(
            new Promise((resolve) => (resolveFetch = resolve)),
        );

        const first = useInfoStore.getState().fetchInfo();
        const second = useInfoStore.getState().fetchInfo();

        expect(AppFetch.info).toHaveBeenCalledTimes(1);

        resolveFetch(info());
        await expect(first).resolves.toEqual(await second);
    });

    it("starts a fresh request once the previous one has settled", async () => {
        vi.spyOn(AppFetch, "info").mockResolvedValue(info());

        await useInfoStore.getState().fetchInfo(true);
        await useInfoStore.getState().fetchInfo(true);

        expect(AppFetch.info).toHaveBeenCalledTimes(2);
    });

    it("returns the cached value without fetching when info is already known", async () => {
        vi.spyOn(AppFetch, "info").mockResolvedValue(info());
        useInfoStore.setState({ info: info({ id: "cached" }) });

        const result = await useInfoStore.getState().fetchInfo();

        expect(AppFetch.info).not.toHaveBeenCalled();
        expect(result.id).toBe("cached");
    });

    /* The actual reported shape: a direct link to /admin mounts <App> (whose
     * bootstrap() calls the unforced fetchInfo()) and Admin.tsx (which calls
     * fetchInfo(true) to seed its form) at the same time - with nothing
     * cached yet, force didn't stop both from firing independent requests
     * for the same information. */
    it("dedupes an unforced call against a forced one already in flight, with nothing cached yet", async () => {
        let resolveFetch: (value: GameInfo) => void = () => {};
        vi.spyOn(AppFetch, "info").mockReturnValue(
            new Promise((resolve) => (resolveFetch = resolve)),
        );

        const unforced = useInfoStore.getState().fetchInfo();
        const forced = useInfoStore.getState().fetchInfo(true);

        expect(AppFetch.info).toHaveBeenCalledTimes(1);

        resolveFetch(info({ id: "fresh" }));
        expect((await unforced).id).toBe("fresh");
        expect((await forced).id).toBe("fresh");
    });

    it("rejects and clears the in-flight slot on a failed fetch, so the next call retries", async () => {
        vi.spyOn(AppFetch, "info").mockRejectedValueOnce(new Error("down"));

        await expect(useInfoStore.getState().fetchInfo()).rejects.toThrow(
            "down",
        );

        vi.spyOn(AppFetch, "info").mockResolvedValueOnce(info());
        await expect(useInfoStore.getState().fetchInfo()).resolves.toBeTruthy();

        expect(AppFetch.info).toHaveBeenCalledTimes(2);
    });
});
