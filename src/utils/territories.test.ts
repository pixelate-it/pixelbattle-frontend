import { describe, expect, it } from "vitest";
import type { TerritoryMap } from "@interfaces";
import {
    applyTerritoryUpdate,
    indexTerritories,
    sectorOf,
    sectorOrigin,
} from "./territories";

const map = (over: Partial<TerritoryMap> = {}): TerritoryMap => ({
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
    ...over,
});

describe("sectorOf", () => {
    it("puts the first sector's pixels in sector 0", () => {
        expect(sectorOf({ x: 0, y: 63 }, 64)).toEqual({ x: 0, y: 0 });
        expect(sectorOf({ x: 64, y: 0 }, 64)).toEqual({ x: 1, y: 0 });
    });

    /* Truncation would put -1 in sector 0 with the pixel at 0; floor is what
     * the server keys sectors by. */
    it("floors negative coordinates into negative sectors", () => {
        expect(sectorOf({ x: -1, y: -64 }, 64)).toEqual({ x: -1, y: -1 });
        expect(sectorOf({ x: -65, y: 0 }, 64)).toEqual({ x: -2, y: 0 });
    });

    it("round-trips through a sector's origin", () => {
        expect(sectorOrigin({ x: -2, y: 3 }, 64)).toEqual({ x: -128, y: 192 });
        expect(sectorOf(sectorOrigin({ x: -2, y: 3 }, 64), 64)).toEqual({
            x: -2,
            y: 3,
        });
    });
});

describe("indexTerritories", () => {
    const sector = {
        x: -1,
        y: 0,
        holder: "5",
        share: 0.4,
        challenger: null,
        challengerShare: 0,
    };

    it("finds the sector under a pixel and its holder", () => {
        const index = indexTerritories(
            map({
                sectors: [sector],
                tags: [{ id: "5", name: "Red", color: null, disbanded: false }],
            }),
        );

        expect(index.sectorAt({ x: -10, y: 5 })).toBe(sector);
        expect(index.sectorAt({ x: 10, y: 5 })).toBeNull();
        expect(index.tag("5")?.name).toBe("Red");
        expect(index.tag(null)).toBeNull();
        expect(index.tag("9")).toBeNull();
    });
});

describe("applyTerritoryUpdate", () => {
    const red = { id: "5", name: "Red", color: null, disbanded: false };
    const blue = { id: "6", name: "Blue", color: null, disbanded: false };
    const held = {
        x: 0,
        y: 0,
        holder: "5",
        share: 0.4,
        challenger: "6",
        challengerShare: 0.35,
    };
    const base = () =>
        map({ sampledAt: 1000, sectors: [held], tags: [red, blue] });

    it("swaps holder and challenger when the challenger takes it", () => {
        const result = applyTerritoryUpdate(base(), {
            sampledAt: 2000,
            changed: [{ x: 0, y: 0, holder: "6" }],
        })!;

        expect(result.unknownTags).toBe(false);
        expect(result.map.sampledAt).toBe(2000);
        expect(result.map.sectors).toEqual([
            {
                x: 0,
                y: 0,
                holder: "6",
                share: 0.35,
                challenger: "5",
                challengerShare: 0.4,
            },
        ]);
    });

    /* Seen in the browser: the challenger's figure came from a load before
     * the push that won the sector, and read as 1% against a 2% bar. */
    it("never shows a new holder under the hold share", () => {
        const result = applyTerritoryUpdate(
            map({
                sampledAt: 1000,
                holdShare: 0.3,
                sectors: [{ ...held, challengerShare: 0.1 }],
                tags: [red, blue],
            }),
            { sampledAt: 2000, changed: [{ x: 0, y: 0, holder: "6" }] },
        )!;

        expect(result.map.sectors[0]!.share).toBe(0.3);
    });

    it("adds a newly held sector at the least share a holder can have", () => {
        const result = applyTerritoryUpdate(base(), {
            sampledAt: 2000,
            changed: [{ x: -1, y: 2, holder: "5" }],
        })!;

        expect(result.map.sectors).toContainEqual({
            x: -1,
            y: 2,
            holder: "5",
            share: 0.3,
            challenger: null,
            challengerShare: 0,
        });
    });

    it("makes a lost sector nobody's", () => {
        const result = applyTerritoryUpdate(base(), {
            sampledAt: 2000,
            changed: [{ x: 0, y: 0, holder: null }],
        })!;

        expect(result.map.sectors[0]).toMatchObject({ holder: null, share: 0 });
    });

    /* A tag founded after the map was loaded has no name or colour here. */
    it("says when a holder is a tag the map does not know", () => {
        const result = applyTerritoryUpdate(base(), {
            sampledAt: 2000,
            changed: [{ x: 1, y: 0, holder: "9" }],
        })!;

        expect(result.unknownTags).toBe(true);
    });

    /* Arriving after a full load that already includes it - a reconnect
     * refetch racing the broadcast - it must not roll the map back. */
    it("ignores an update the map already has", () => {
        expect(
            applyTerritoryUpdate(base(), {
                sampledAt: 1000,
                changed: [{ x: 0, y: 0, holder: null }],
            }),
        ).toBeNull();
    });
});
