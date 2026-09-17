import { create } from "zustand";
import { AppFetch } from "@classes/AppFetch";
import type { GameModeConfig, ModeLiveState, ModeManifest } from "@interfaces";
import { dedupeInflight } from "@utils";

export interface ModesStore {
    /**
     * What the socket last said, or null until it has said anything.
     *
     * Null and empty are different answers: empty is "this season runs no
     * modes", null is "nobody has told us yet", and only the second one may
     * fall back to what the season was scheduled with.
     */
    live: ModeLiveState[] | null;

    /**
     * Derived from `GET /game` - the modes the season was scheduled with.
     *
     * The client loads with this and nothing else: a full `GameState` only
     * goes out when something changes, so a player joining a quiet season
     * would otherwise sit with no idea what it is being played under until the
     * first lifecycle event.
     */
    scheduled: ModeLiveState[];

    setLive: (states: ModeLiveState[]) => void;
    setScheduled: (modes: GameModeConfig[] | undefined) => void;

    /** The modes running now, from whichever source has heard most recently. */
    states: () => ModeLiveState[];
    find: (id: string) => ModeLiveState | undefined;

    /**
     * The colors this season allows, or null if it does not restrict them.
     *
     * Null rather than an empty array, which would read as "no color may be
     * placed" - a season without the palette mode allows every color, and the
     * two must not be confused by a picker deciding what to grey out.
     */
    allowedColors: () => number[] | null;

    /**
     * The color chosen out of the season's palette, or null when no season
     * restricts them.
     *
     * A layer over the player's own selection, never a replacement for it.
     * `usePaletteStore` is persisted and the palette in it is something players
     * build up and keep across seasons, so a restriction that wrote into it
     * would spend a season's rule on data that outlives the season - and
     * `reset()` restores the app defaults, not what they had. Kept here, the
     * player's choice comes back untouched the moment the restriction lifts,
     * because nothing ever overwrote it.
     */
    seasonColor: number | null;
    setSeasonColor: (color: number | null) => void;

    /**
     * Corrects the allowed set from a refusal, which carries it.
     *
     * The one update that does not come from a broadcast, and it is the one
     * that matters most: a client whose palette has drifted is a client whose
     * every placement is refused, and it has just been told exactly what it
     * got wrong. Adds the mode if it was not known to be running - being
     * refused by it is proof enough that it is.
     */
    setPaletteColors: (colors: number[]) => void;

    /**
     * What every mode this server can run is called and how it is described.
     *
     * Fetched rather than bundled: the server can be deployed ahead of this
     * build, and then it runs modes this bundle has never heard of. Held here
     * rather than per-component so the several places that name a mode share
     * one request.
     */
    manifests: ModeManifest[];
    fetchManifests: () => Promise<ModeManifest[]>;
    manifest: (id: string) => ModeManifest | undefined;

    clear: () => void;
}

/* One request for the whole page, however many components ask at once. Kept
 * outside the store because a promise is not state - it is not rendered, and
 * writing it in would wake every subscriber twice for nothing. */
const manifestsInflight = dedupeInflight<ModeManifest[]>();

/**
 * What the season's game modes are doing.
 *
 * Two sources feeding one list, because they answer different halves: HTTP
 * says what the season was scheduled with and is available at load, the socket
 * says what is running right now and is the only notice of a mode switched on
 * or stopped mid-season. Once the socket has spoken it wins outright - it is
 * strictly fresher, and it carries everything the HTTP half did.
 */
export const useModesStore = create<ModesStore>((set, get) => ({
    live: null,
    scheduled: [],

    setLive: (live) => set({ live }),

    setScheduled: (modes) =>
        set({
            scheduled: (modes ?? [])
                // A stopped mode stays on the document so the season remembers
                // what it was played under. It is not running, so it is not
                // part of this.
                .filter((mode) => !mode.disabledAt)
                .map(fromConfig),
        }),

    states: () => get().live ?? get().scheduled,

    find: (id) =>
        get()
            .states()
            .find((mode) => mode.id === id),

    allowedColors: () => get().find("palette")?.palette?.colors ?? null,

    seasonColor: null,
    setSeasonColor: (seasonColor) => set({ seasonColor }),

    setPaletteColors: (colors) => {
        const entry: ModeLiveState = { id: "palette", palette: { colors } };

        // Replaced in place where it exists: the order is the registry's, and
        // it is what the modes are listed in.
        const withPalette = (states: ModeLiveState[]) =>
            states.some((mode) => mode.id === "palette")
                ? states.map((mode) => (mode.id === "palette" ? entry : mode))
                : [...states, entry];

        /* Written into whichever list is being read - see `states`. Writing
         * only the scheduled one would be silently ignored on any client that
         * has heard from the socket, which is every client that has been open
         * for a while: exactly the ones whose palette is out of date. */
        const { live } = get();

        if (live) set({ live: withPalette(live) });
        else set({ scheduled: withPalette(get().scheduled) });
    },

    manifests: [],

    fetchManifests: () => {
        const { manifests } = get();
        if (manifests.length) return Promise.resolve(manifests);

        return manifestsInflight(() =>
            AppFetch.modeManifests()
                .then((fetched) => {
                    set({ manifests: fetched });
                    return fetched;
                })
                .catch(() => {
                    /* A mode with no manifest renders as a bare id, and one
                     * failed request should not leave it that way for the
                     * life of the page - `manifests` stays empty, so the next
                     * caller retries. */
                    return [];
                }),
        );
    },

    manifest: (id) => get().manifests.find((entry) => entry.id === id),

    clear: () => set({ live: null, scheduled: [], seasonColor: null }),
}));

/**
 * Reads the live-looking half out of a season's stored settings.
 *
 * Only the palette has anything to recover this way, and it is the one that
 * matters: a player has to be able to see which colors a season allows
 * before anything happens on it, not after the first refusal.
 */
function fromConfig(mode: GameModeConfig): ModeLiveState {
    const colors = mode.config?.colors;

    if (mode.id === "palette" && Array.isArray(colors))
        return { id: mode.id, palette: { colors: colors as number[] } };

    return { id: mode.id };
}
