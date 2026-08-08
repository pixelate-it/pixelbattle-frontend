import { create } from "zustand";
import { AppFetch } from "@classes";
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
    /** Whether pixels may be placed right now. */
    isRunning: () => boolean;
    endGame: () => void;
    startGame: () => void;
    setInfo: (info: GameInfo | null) => void;
    clear: () => void;
}

export const useInfoStore = create<InfoStore>((set, get) => ({
    info: null,
    isLoading: false,
    error: null,
    fetchInfo: async (force = false): Promise<GameInfo> => {
        const { info } = get();

        if (info && !force && !get().isLoading) {
            return info;
        }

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

            return processedInfo;
        } catch (error) {
            const errorMessage =
                error instanceof Error
                    ? error.message
                    : "Failed to fetch game info";
            set({
                error: errorMessage,
                isLoading: false,
            });
            throw error;
        }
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
    },
    clear: () => {
        set({
            info: null,
            error: null,
            isLoading: false,
        });
    },
}));
