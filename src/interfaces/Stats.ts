import type { UserRole } from "./Profile";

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

export interface RollbackResult {
    /** False when this was only a preview. Echoes back what was asked for. */
    applied: boolean;
    /** Epoch ms of the cutoff the server actually used. */
    since: number;
    /** How many pixels were (or would be) rewritten. */
    pixels: number;
    user: string;
}
