import { create } from "zustand";
import { AppFetch } from "@classes/AppFetch";
import type { TerritoryMap } from "@interfaces";
import { indexTerritories, type TerritoryIndex } from "@utils/territories";
import { config } from "@config";

export interface TerritoriesState {
    map: TerritoryMap | null;
    /** `map`, indexed for hover lookups. Rebuilt with it, never on its own. */
    index: TerritoryIndex | null;
    isLoading: boolean;
    error: boolean;

    /** Whether the sector layer is drawn over the canvas. */
    visible: boolean;
    toggle: () => void;
    hide: () => void;

    fetch: () => Promise<void>;

    /**
     * Keeps the map fresh for as long as the returned function has not been
     * called. The layer watches while it is showing and the panel while it is
     * open, so nobody who looks at neither costs the server a request.
     */
    watch: () => () => void;
}

let watchers = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/* Deliberately not persisted, like the heatmap: it tints the artwork, so it
 * should be something you turn on to look at rather than a setting you forget
 * is on. */
export const useTerritoriesStore = create<TerritoriesState>((set, get) => ({
    map: null,
    index: null,
    isLoading: false,
    error: false,

    visible: false,
    toggle: () => set((state) => ({ visible: !state.visible })),
    hide: () => set({ visible: false }),

    fetch: async () => {
        // A slow response must not stack up behind itself on the next tick.
        if (get().isLoading) return;

        set({ isLoading: true });

        try {
            const map = await AppFetch.territories();
            set({ map, index: indexTerritories(map), error: false });
        } catch {
            // Whatever is showing stays; the next tick tries again.
            set({ error: true });
        } finally {
            set({ isLoading: false });
        }
    },

    watch: () => {
        watchers++;

        if (watchers === 1) {
            void get().fetch();
            timer = setInterval(
                () => void get().fetch(),
                config.time.update.territories,
            );
        }

        let released = false;

        return () => {
            // Idempotent, so an effect cleanup run twice cannot stop another's poll.
            if (released) return;
            released = true;

            watchers--;

            if (watchers === 0 && timer) {
                clearInterval(timer);
                timer = null;
            }
        };
    },
}));
