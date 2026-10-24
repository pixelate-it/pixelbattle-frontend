import { create } from "zustand";
import { AppFetch } from "@classes/AppFetch";
import type { TerritoryMap } from "@interfaces";
import {
    applyTerritoryUpdate,
    indexTerritories,
    type TerritoryIndex,
    type TerritoryUpdate,
} from "@utils/territories";
import { config } from "@config";
import { useInfoStore } from "./info";
import { useTimeTravelStore } from "./timetravel";

export interface WatchOptions {
    /**
     * Whether to keep re-reading the map on an interval. The holders arrive
     * over the socket the moment they change, so the layer needs no poll;
     * the standings - shares and scores, which move every minute and are not
     * on the wire - do, while somebody is reading them.
     */
    poll: boolean;
}

export interface TerritoriesState {
    map: TerritoryMap | null;
    /** `map`, indexed for hover lookups. Rebuilt with it, never on its own. */
    index: TerritoryIndex | null;
    isLoading: boolean;
    error: boolean;

    /** Whether the sector layer is drawn over the canvas. */
    visible: boolean;
    toggle: () => void;
    show: () => void;
    hide: () => void;

    fetch: () => Promise<void>;

    /**
     * Keeps the map loaded for as long as the returned function has not been
     * called. The layer watches while it is showing and the panel while it is
     * open, so nobody who looks at neither costs the server a request. The
     * first watcher loads it afresh, and the last one leaving drops it, so a
     * map is never shown from before a stretch nobody was watching.
     */
    watch: (options: WatchOptions) => () => void;

    /** A sample's news from the socket - see `applyTerritoryUpdate`. */
    applyUpdate: (update: TerritoryUpdate) => void;

    /**
     * The socket came (back) up, or the season changed: whatever arrived in
     * between is not on the map, so reload it if anybody is watching.
     */
    resync: () => void;
}

let watchers = 0;
let pollers = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/* Bumped when the last watcher leaves, so a load already in flight cannot put
 * a map back that nobody is looking at - and that would then be shown, stale,
 * to the next one. */
let generation = 0;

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
    show: () => set({ visible: true }),
    hide: () => set({ visible: false }),

    fetch: async () => {
        // A slow response must not stack up behind itself on the next tick.
        if (get().isLoading) return;

        const ticket = generation;
        set({ isLoading: true });

        try {
            const map = await AppFetch.territories();

            if (ticket !== generation) return;

            /* An update from the socket can have landed while this was out;
             * a load from before that sample would roll the holders back. */
            const current = get().map;
            if (
                current &&
                current.game === map.game &&
                current.sampledAt !== null &&
                (map.sampledAt ?? 0) < current.sampledAt
            )
                return;

            set({ map, index: indexTerritories(map), error: false });
        } catch {
            // Whatever is showing stays; the next poll or update tries again.
            if (ticket === generation) set({ error: true });
        } finally {
            set({ isLoading: false });
        }
    },

    watch: ({ poll }) => {
        watchers++;
        if (poll) pollers++;

        if (watchers === 1) void get().fetch();

        if (poll && !timer)
            timer = setInterval(
                () => void get().fetch(),
                config.time.update.territories,
            );

        let released = false;

        return () => {
            // Idempotent, so an effect cleanup run twice cannot stop another's poll.
            if (released) return;
            released = true;

            watchers--;
            if (poll) pollers--;

            if (pollers === 0 && timer) {
                clearInterval(timer);
                timer = null;
            }

            if (watchers === 0) {
                generation++;
                set({ map: null, index: null, error: false });
            }
        };
    },

    applyUpdate: (update) => {
        const map = get().map;
        if (!map) return;

        const result = applyTerritoryUpdate(map, update);
        if (!result) return;

        set({ map: result.map, index: indexTerritories(result.map) });

        // A tag founded since the load has no name or colour here yet.
        if (result.unknownTags) void get().fetch();
    },

    resync: () => {
        if (watchers > 0) void get().fetch();
    },
}));

/**
 * Whether the territories are on show right now: turned on, the canvas not
 * showing the past (the server only knows who holds what now), and a season
 * with the tag war. One spelling for the layer, the hover readout and the
 * panel, which disagreed when each had its own - the readout went on naming
 * today's holder over a canvas from yesterday.
 */
export function territoriesShown(): boolean {
    return (
        useTerritoriesStore.getState().visible &&
        !useTimeTravelStore.getState().active &&
        useInfoStore.getState().info?.tagsEnabled !== false
    );
}

/** `territoriesShown`, for a component that has to re-render with it. */
export function useTerritoriesShown(): boolean {
    const visible = useTerritoriesStore((state) => state.visible);
    const travelling = useTimeTravelStore((state) => state.active);
    const tagsEnabled = useInfoStore(
        (state) => state.info?.tagsEnabled !== false,
    );

    return visible && !travelling && tagsEnabled;
}
