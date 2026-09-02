import { create } from "zustand";
import { AppFetch } from "@classes/AppFetch";
import { GameStatus, type GameInfo } from "@interfaces";
import { useModesStore } from "./modes";

export interface InfoStore {
    info: GameInfo | null;
    isLoading: boolean;
    error: string | null;

    /**
     * Cached after the first call - the socket keeps `info` current, so
     * ordinary callers never need to ask twice. Pass `force` where a stale
     * read would be acted on rather than displayed (the admin panel seeds its
     * form fields from this).
     */
    fetchInfo: (force?: boolean) => Promise<GameInfo>;
    /**
     * Resolves once a fetch has settled, successfully or not.
     *
     * For the things that must not *guess* at the canvas' window. `info` being
     * null means "not asked yet", but `canvasCorner(null)` answers the origin -
     * a perfectly good answer for a season that has never moved, and silently
     * wrong for one that has. Anything that reads the corner once and acts on
     * it has to know which of those it is looking at.
     *
     * Two things did, and both were visible: the camera aimed at a shared
     * `?x=&y=` link landed in the wrong place whenever the info request lost
     * its race with the image request, and a stencil drew at the origin and
     * then jumped to its real position a moment later.
     *
     * Settled rather than loaded, so a backend that is down costs a wrong
     * frame rather than a canvas that never appears.
     */
    whenSettled: () => Promise<void>;
    /** Whether pixels may be placed right now. */
    isRunning: () => boolean;
    endGame: () => void;
    startGame: () => void;
    setInfo: (info: GameInfo | null) => void;
    clear: () => void;
}

/* Resolved by the first settled fetch. Module-level rather than store state
 * because a promise is not something a component should re-render on. */
let settle: () => void;
const settled = new Promise<void>((resolve) => (settle = resolve));

/* usePlaceStore.fetchImage() has the same guard for the same reason: two
 * callers with nothing cached yet (bootstrap()'s own fetch racing a direct
 * admin-panel `fetchInfo(true)`, say) would otherwise fire independent
 * requests, and whichever response lands second wins regardless of which was
 * actually sent first. */
let inflight: Promise<GameInfo> | null = null;

export const useInfoStore = create<InfoStore>((set, get) => ({
    info: null,
    isLoading: false,
    error: null,
    whenSettled: () => {
        /* Already known by another route - the socket's GameState arrives
         * through setInfo and does not go through fetchInfo at all. Without
         * this a caller could wait on a fetch nobody is going to make. */
        if (get().info) settle();

        return settled;
    },
    fetchInfo: (force = false): Promise<GameInfo> => {
        const { info } = get();

        if (info && !force && !get().isLoading) {
            return Promise.resolve(info);
        }

        if (inflight) return inflight;

        const run = doFetchInfo(set).finally(() => {
            if (inflight === run) inflight = null;
        });

        inflight = run;
        return run;
    },
    // `status` is authoritative; `ended` is the legacy mirror the API still
    // sends, so both are kept in step wherever the game's state changes.
    isRunning: () => {
        const { info } = get();

        if (!info) return false;
        if (info.status !== undefined)
            return info.status === GameStatus.Running;

        return !info.ended;
    },
    endGame: () => {
        const { info } = get();

        if (!info) return;

        set({
            info: {
                ...info,
                ended: true,
                status: GameStatus.Ended,
            },
        });
    },
    startGame: () => {
        const { info } = get();

        if (!info) return;

        set({
            info: {
                ...info,
                ended: false,
                status: GameStatus.Running,
            },
        });
    },
    setInfo: (info: GameInfo | null) => {
        set({ info });

        // Whatever route it came by, the window is known now.
        if (info) settle();
    },
    clear: () => {
        set({
            info: null,
            error: null,
            isLoading: false,
        });
    },
}));

async function doFetchInfo(
    set: (partial: Partial<InfoStore>) => void,
): Promise<GameInfo> {
    set({ isLoading: true, error: null });

    try {
        const apiInfo = await AppFetch.info();
        const processedInfo = {
            ...apiInfo,
            cooldown: apiInfo.cooldown,
        };

        set({
            info: processedInfo,
            isLoading: false,
        });

        /* The season's modes ride on this response, and this response is
         * what a client loads with: a full GameState only goes out when
         * something changes, so on a quiet season nothing would ever say
         * what it is being played under. */
        useModesStore.getState().setScheduled(processedInfo.modes);

        settle();

        return processedInfo;
    } catch (error) {
        const errorMessage =
            error instanceof Error ? error.message : "Failed to fetch game info";
        set({
            error: errorMessage,
            isLoading: false,
        });

        /* Settled, not succeeded. A caller waiting on this wants to stop
         * waiting; it will read the corner as the origin, which is the only
         * answer available and no worse than guessing earlier. */
        settle();

        throw error;
    }
}
