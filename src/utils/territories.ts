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

/** The socket's `TerritoryUpdate`, with ids as strings like the HTTP map's. */
export interface TerritoryUpdate {
    sampledAt: number;
    changed: { x: number; y: number; holder: string | null }[];
}

/**
 * Folds a socket update into a map loaded over HTTP.
 *
 * Holders are exact - they only ever change at a sample, and this is that
 * sample's news. Shares are not on the wire, so they are estimated until the
 * next full load says better: a sector taken by its challenger swaps the two
 * figures, and the new holder never shows less than `holdShare`, the least a
 * holder can have.
 *
 * @returns null for an update the map already has (one from a sample at or
 * before the map's own), otherwise the new map and whether it names a tag the
 * map has no name or colour for - a newly founded one - which only a full
 * load can supply.
 */
export function applyTerritoryUpdate(
    map: TerritoryMap,
    update: TerritoryUpdate,
): { map: TerritoryMap; unknownTags: boolean } | null {
    if (map.sampledAt !== null && update.sampledAt <= map.sampledAt)
        return null;

    const sectors = new Map<string, TerritorySector>();
    for (const sector of map.sectors)
        sectors.set(key(sector.x, sector.y), sector);

    const known = new Set(map.tags.map((tag) => tag.id));
    let unknownTags = false;

    for (const { x, y, holder } of update.changed) {
        const before = sectors.get(key(x, y));

        if (holder !== null && !known.has(holder)) unknownTags = true;

        if (holder === null) {
            if (before)
                sectors.set(key(x, y), { ...before, holder: null, share: 0 });
            continue;
        }

        const tookFromChallenger = before?.challenger === holder;

        sectors.set(key(x, y), {
            x,
            y,
            holder,
            /* Never under `holdShare`: a holder has at least that, by the
             * rule that made it one. The challenger's figure is from the last
             * full load and is usually what it had *before* the push that
             * won the sector - a sector just taken read as "1%" against a 2%
             * bar. */
            share: Math.max(
                tookFromChallenger ? before.challengerShare : 0,
                map.holdShare,
            ),
            challenger: tookFromChallenger ? before.holder : null,
            challengerShare: tookFromChallenger ? before.share : 0,
        });
    }

    return {
        map: {
            ...map,
            sampledAt: update.sampledAt,
            sectors: [...sectors.values()],
        },
        unknownTags,
    };
}
