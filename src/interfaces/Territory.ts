/**
 * The territories - the backend's `GET /territories` and the season and
 * campaign records beside it. Ids are strings: the backend serialises every
 * bigint that way.
 *
 * A sector is a square of `sectorSize` pixels, named by `floor(coordinate /
 * sectorSize)` on each axis - so its coordinates are in the same signed,
 * season-fixed system a pixel's are, just divided down. Turning one into a
 * place in the image goes through the same `toRender` as a pixel.
 */

export interface TerritoryTag {
    id: string;
    name: string;
    color: string | null;
    /** Its pixels are still on the canvas, and hold nothing. */
    disbanded: boolean;
}

export interface TerritorySector {
    x: number;
    y: number;
    /** Who holds it as of the last sample, or nobody. */
    holder: string | null;
    /** The holder's mature pixels, as a share of the sector's area. */
    share: number;
    /** The strongest tag that is not the holder. */
    challenger: string | null;
    challengerShare: number;
}

export interface TerritoryScore {
    tag: string;
    score: number;
    /** Sectors held as of the last sample. */
    sectors: number;
    peakSectors: number;
}

export interface TerritoryMap {
    game: string;
    /** False between seasons, when this is the last season's map. */
    running: boolean;
    sectorSize: number;
    /** How long a pixel has to stand before it counts. */
    maturityMs: number;
    /** Share of a sector a tag needs to hold it. */
    holdShare: number;
    /**
     * When players who have painted for one tag stop being able to join
     * another. Null when no season is running.
     */
    transferClosesAt: number | null;
    sampledAt: number | null;
    sectors: TerritorySector[];
    /** Best first. */
    scores: TerritoryScore[];
    tags: TerritoryTag[];
}
