import type { UserRole } from "./Profile";
import type { GameStatus } from "./Info";
import type { Ban } from "./Ban";

/**
 * Achievement identifiers, as the API sends them.
 *
 * Names rather than the raw bitfield: the bit order is a persisted format on
 * the server, and a client copy of it would eventually drift from the real one
 * and silently re-label everyone's profile.
 */
export type Achievement =
    | "first-pixel"
    | "hundred"
    | "thousand"
    | "ten-thousand"
    | "hundred-thousand"
    | "veteran"
    | "old-guard"
    | "champion"
    | "podium"
    | "top-ten"
    | "dedication"
    | "prolific"
    | "survivor"
    | "landlord"
    | "early-bird"
    | "last-stand"
    | "marathon"
    | "team-player";

export interface LifetimeStats {
    placed: number;
    survived: number;
    seasons: number;
    achievements: Achievement[];
}

export interface SeasonStatsRow {
    /** Season id. */
    game: string;
    /** Null for a season whose document has since been removed. */
    name: string | null;
    endedAt: number | null;
    rank: number;
    placed: number;
    survived: number;
    firstAt: number;
    lastAt: number;
    tag: string | null;
    achievements: Achievement[];
}

export interface UserStats {
    user: {
        id: string;
        username: string | null;
        role: UserRole | null;
        avatar: string | null;
    };
    lifetime: LifetimeStats;
    seasons: SeasonStatsRow[];
}

interface FlaggedUserRef {
    id: string;
    username: string | null;
    role: UserRole | null;
    avatar: string | null;
}

/** Only the fields used for display on the restricted staff page. */
export interface FlaggedEntry {
    user: FlaggedUserRef;
    reasons: { key: string; count: number }[];
}

export interface FlaggedSeason {
    game: {
        id: string;
        name: string;
        status: GameStatus;
    };
    /** False between seasons - nothing to triage yet, not an error. */
    running: boolean;
    /** Size of the full flagged set - the verdict is computed at read time,
     * not stored, so this counts what `entries` was paged out of. */
    total: number;
    entries: FlaggedEntry[];
}

export interface RollbackResult {
    /** False when this was only a preview. Echoes back what was asked for. */
    applied: boolean;
    /** Epoch ms of the cutoff the server actually used. */
    since: number;
    /** How many pixels were (or would be) rewritten. */
    pixels: number;
    user: string;
    /**
     * Applied only: whether the season's recording was rewritten as well as
     * the canvas. False means the stats and the heat map still count what was
     * reverted.
     */
    archived?: boolean;
    /** Applied only: the ban this call issued, when `ban: true` was sent. */
    ban?: Ban | null;
    /** Applied only: the live ban that made `ban: true` issue none. */
    existingBan?: Ban | null;
}
