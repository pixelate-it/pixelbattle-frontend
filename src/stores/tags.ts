import { create } from "zustand";
import { AppFetch } from "@classes/AppFetch";
import type { TagLeaderboard } from "@interfaces";

export interface TagsState {
    standings: TagLeaderboard | null;
    isLoading: boolean;
    error: string | null;

    fetchStandings: () => Promise<void>;
    clear: () => void;
}

export const useTagsStore = create<TagsState>((set, get) => ({
    standings: null,
    isLoading: false,
    error: null,

    fetchStandings: async () => {
        /* The panel polls on an interval, so a slow response must not stack up
         * behind itself - drop the tick rather than queue another request. */
        if (get().isLoading) return;

        set({ isLoading: true });

        try {
            set({ standings: await AppFetch.tagStandings(), error: null });
        } catch (error) {
            set({
                error:
                    error instanceof Error
                        ? error.message
                        : "Failed to load tag standings",
            });
        } finally {
            set({ isLoading: false });
        }
    },

    clear: () => set({ standings: null, error: null, isLoading: false }),
}));
