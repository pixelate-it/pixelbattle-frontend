/** Mirrors GameStatus in the backend's src/modules/game/entity.ts. */
export enum GameStatus {
    Scheduled = 0,
    Running = 1,
    Ended = 2,
    Cancelled = 3,
}

/** Where existing artwork sits after the canvas grows. */
export const CANVAS_ANCHORS = [
    "top-left",
    "top-right",
    "bottom-left",
    "bottom-right",
    "center",
] as const;

export type CanvasAnchor = (typeof CANVAS_ANCHORS)[number];

export interface CanvasSize {
    width: number;
    height: number;

    /**
     * Where the canvas' local (0, 0) sits relative to the season's *canonical*
     * (0, 0) - `canonical = local - origin`.
     *
     * An expansion grows the canvas around the existing artwork, so unless it
     * was anchored top-left every pixel changes its (x, y) without the art
     * having moved. Anything kept past that moment - a shared link, a saved
     * stencil - has to be stored canonically and converted for display. See
     * `src/utils/canonical.ts`.
     *
     * Optional, and read through `canvasOrigin()`: an older backend omits
     * them, and a season that has never been expanded means zero either way.
     */
    originX?: number;
    originY?: number;
}

export interface GameInfo {
    id: string;
    name: string;
    status: GameStatus;
    /** Superseded by `status`; still sent by the API for older clients. */
    ended: boolean;
    cooldown: number;
    online: number;
    /** Epoch ms. */
    startsAt: number;
    endsAt: number | null;
    startedAt: number | null;
    endedAt: number | null;
    /**
     * Whether this season attributes pixels to their author's tag - false runs
     * it without a "tag war".
     *
     * Optional, and read as `!== false`: an older backend omits the field, and
     * that has always meant tags were on.
     */
    tagsEnabled?: boolean;
    canvas: CanvasSize;
}

/** A scheduled/past game as returned by GET /game/schedule. */
export type ScheduledGame = Omit<GameInfo, "online">;

export interface GameDraft {
    name?: string;
    cooldown?: number;
    width?: number;
    height?: number;
    startsAt: number;
    endsAt?: number | null;
}

export type GameEdit = Partial<{
    name: string;
    cooldown: number;
    startsAt: number;
    endsAt: number | null;
}>;

export interface CanvasExpansion extends CanvasSize {
    anchor: CanvasAnchor;
}
