import { describe, it, expect, beforeEach } from "vitest";
import { useModesStore } from "./modes";
import { activeColor, usePaletteStore } from "./palette";

const reset = () =>
    useModesStore.setState({
        live: null,
        scheduled: [],
        manifests: [],
        seasonColor: null,
    });

describe("useModesStore", () => {
    beforeEach(reset);

    it("falls back to the scheduled modes until the socket has spoken", () => {
        useModesStore
            .getState()
            .setScheduled([{ id: "infection", config: {} }]);

        expect(useModesStore.getState().states()).toEqual([
            { id: "infection" },
        ]);
    });

    /* Empty and "not heard from" are different answers, and this is the
       difference: a season that really runs no modes has to be able to say so
       without the stale scheduled list coming back. */
    it("an empty live list means no modes, not no news", () => {
        useModesStore
            .getState()
            .setScheduled([{ id: "infection", config: {} }]);
        useModesStore.getState().setLive([]);

        expect(useModesStore.getState().states()).toEqual([]);
    });

    /* A mode stopped mid-season keeps its entry on the game document - the
       season has to remember what it was played under - but it is not running,
       so it is not part of what the client shows or acts on. */
    it("leaves a stopped mode out of the scheduled list", () => {
        useModesStore.getState().setScheduled([
            { id: "infection", config: {}, disabledAt: 1_700_000_000_000 },
            { id: "decay", config: {} },
        ]);

        expect(useModesStore.getState().states()).toEqual([{ id: "decay" }]);
    });

    it("reads the season's palette out of the config it was scheduled with", () => {
        useModesStore
            .getState()
            .setScheduled([
                { id: "palette", config: { colors: [0xff0000, 0x00ff00] } },
            ]);

        expect(useModesStore.getState().allowedColors()).toEqual([
            0xff0000, 0x00ff00,
        ]);
    });

    /* Null, not an empty array: a season without the palette mode allows every
       colour, and an empty list reads as allowing none. */
    it("allows every colour when no palette mode is running", () => {
        useModesStore.getState().setLive([{ id: "infection" }]);

        expect(useModesStore.getState().allowedColors()).toBeNull();
    });

    it("takes the allowed set from a refusal", () => {
        useModesStore.getState().setLive([
            { id: "palette", palette: { colors: [1, 2] } },
            { id: "infection", infection: { infected: 4, respawnAt: null } },
        ]);

        useModesStore.getState().setPaletteColors([7, 8, 9]);

        expect(useModesStore.getState().allowedColors()).toEqual([7, 8, 9]);
        // In place: the order is the registry's, and it is what modes are
        // listed in.
        expect(
            useModesStore
                .getState()
                .states()
                .map((mode) => mode.id),
        ).toEqual(["palette", "infection"]);
    });

    /* Being refused by the palette mode is proof it is running, whatever this
       client thought - it may have been switched on while the tab slept. */
    it("adds the palette mode when a refusal is the first news of it", () => {
        useModesStore.getState().setLive([{ id: "infection" }]);
        useModesStore.getState().setPaletteColors([3]);

        expect(useModesStore.getState().allowedColors()).toEqual([3]);
    });
});

describe("the season colour layer", () => {
    beforeEach(reset);

    /* The player's own palette is persisted and outlives the season. A rule
       that lasts a fortnight has no business editing it, so the season's
       choice sits in a layer above it and `activeColor` reads through. */
    it("leaves the player's own selection alone", () => {
        const own = usePaletteStore.getState().selected;

        useModesStore.getState().setSeasonColor(0x123456);

        expect(activeColor().toNumber()).toBe(0x123456);
        expect(usePaletteStore.getState().selected).toBe(own);
    });

    it("gives the player's colour back when the restriction lifts", () => {
        const own = usePaletteStore.getState().selected;

        useModesStore.getState().setSeasonColor(0x123456);
        useModesStore.getState().setSeasonColor(null);

        expect(activeColor()).toBe(own);
    });
});
