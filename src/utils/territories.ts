import type { TerritoryMap, TerritorySector, TerritoryTag } from "@interfaces";
import type { Coordinate } from "./coordinates";

/**
 * The sector a pixel coordinate falls in.
 *
 * `Math.floor`, not truncation: coordinates are signed, and the pixel at -1
 * belongs to sector -1, not to sector 0 alongside the pixel at 0. Kept free of
 * store imports like `coordinates.ts`, so it can be tested on its own.
 */
export function sectorOf(point: Coordinate, sectorSize: number): Coordinate {
    return {
        x: Math.floor(point.x / sectorSize),
        y: Math.floor(point.y / sectorSize),
    };
}

/** The coordinate of a sector's top-left pixel. */
export function sectorOrigin(
    sector: Coordinate,
    sectorSize: number,
): Coordinate {
    return { x: sector.x * sectorSize, y: sector.y * sectorSize };
}

const key = (x: number, y: number) => `${x},${y}`;

/**
 * A map's sectors and tags, indexed for the lookups a hover makes - one per
 * pointer move, against a list of up to a few thousand sectors.
 */
export interface TerritoryIndex {
    sectorAt(point: Coordinate): TerritorySector | null;
    tag(id: string | null): TerritoryTag | null;
}

export function indexTerritories(map: TerritoryMap): TerritoryIndex {
    const sectors = new Map<string, TerritorySector>();
    for (const sector of map.sectors)
        sectors.set(key(sector.x, sector.y), sector);

    const tags = new Map(map.tags.map((tag) => [tag.id, tag]));

    return {
        sectorAt(point) {
            const { x, y } = sectorOf(point, map.sectorSize);
            return sectors.get(key(x, y)) ?? null;
        },
        tag(id) {
            return id === null ? null : (tags.get(id) ?? null);
        },
    };
}
