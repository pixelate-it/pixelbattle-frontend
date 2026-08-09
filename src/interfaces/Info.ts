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
    /**
     * Modes this season is played under, with the settings it was scheduled
     * with. Not the manifests - those are the same for every season and come
     * from `GET /game/modes`; this is what *this* one chose.
     *
     * Optional for the same reason `tagsEnabled` is: an older backend omits it
     * and that means a plain season.
     */
    modes?: GameModeConfig[];
    canvas: CanvasSize;
}

/** One mode a season runs. `config` is shaped by that mode's schema. */
export interface GameModeConfig {
    id: string;
    config: Record<string, unknown>;
    /** Set when the mode was stopped mid-season; null while it is running. */
    disabledAt?: number | null;
    /**
     * When the mode switches itself back off, or null if it runs until it is
     * stopped by hand.
     *
     * A trial: how a combination of modes gets tried on real players without
     * scheduling a season to do it, which would end the one being played.
     */
    trialUntil?: number | null;
}

/**
 * What one of the season's modes is doing right now.
 *
 * The socket's half of the picture: `GameModeConfig` is what the season was
 * scheduled with and comes over HTTP, this is what the modes are up to and
 * rides on every full `GameState`. The list is also the only notice an
 * already-connected client gets that a mode was switched on or stopped
 * mid-season - a mode that is running is in it, and one that is not, is not.
 */
export interface ModeLiveState {
    id: string;
    /** Set by the "palette" mode: the colours this season allows. */
    palette?: { colors: number[] };
    /** Set by the "inflation" mode: the canvas that has to be held up. */
    inflation?: {
        /** Current side, and the frame it may never grow past. Always square. */
        side: number;
        maxSide: number;
        /** Largest single holding, in tenths of a percent of the canvas. */
        share: number;
        /** Epoch ms of the next cut, or null while the share is holding. */
        shrinkAt: number | null;
    };
    /** Set by the "infection" mode. */
    infection?: {
        /** Pixels the blot holds - the figure its growth rate is taken from. */
        infected: number;
        /** Epoch ms of the next outbreak, or null while the blot is alive. */
        respawnAt: number | null;
    };
}

/** What a mode is and how it is configured - the same for every season. */
export interface ModeManifest {
    id: string;
    name: string;
    description: string;
    traits: string[];
    /** 0x00RRGGBB. Run through `accentColor` before rendering. */
    accent: number;
    configSchema: ModeSchema;
    defaults: Record<string, unknown>;
}

export interface ModeSchema {
    type: "object";
    required?: string[];
    properties: Record<string, ModeSchemaField>;
}

export interface ModeSchemaField {
    type: "integer" | "number" | "boolean" | "array";
    minimum?: number;
    maximum?: number;
    minItems?: number;
    maxItems?: number;
    items?: { type: string; minimum?: number; maximum?: number };
}

/**
 * What stopping a mode mid-season does with the pixels it painted.
 *
 * - `freeze` - leaves them where they are, still the mode's own.
 * - `release` - hands them back to nobody: colours stay, ownership goes.
 * - `revert` - puts back what the mode painted *over*, as far as the recording
 *   reaches, and releases whatever it could not reach.
 */
export type ModeStopBehaviour = "freeze" | "release" | "revert";

/** A scheduled/past game as returned by GET /game/schedule. */
export type ScheduledGame = Omit<GameInfo, "online">;

export interface GameDraft {
    name?: string;
    cooldown?: number;
    width?: number;
    height?: number;
    startsAt: number;
    endsAt?: number | null;
    /** Only settable before a season starts - see the backend's PATCH /game. */
    modes?: { id: string; config?: Record<string, unknown> }[];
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
