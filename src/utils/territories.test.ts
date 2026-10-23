import { describe, expect, it } from "vitest";
import type { TerritoryMap } from "@interfaces";
import { indexTerritories, sectorOf, sectorOrigin } from "./territories";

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
