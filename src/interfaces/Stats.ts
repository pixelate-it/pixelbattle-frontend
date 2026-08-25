import type { UserRole } from "./Profile";
import type { GameStatus } from "./Info";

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

/**
 * Bot-detection signals for one season row - see the backend's
 * `AGENTS.md` ("Behavioural bot-detection signals") and
 * `plans/unsteady-hand-plan.md` there. Only ever present when the viewer is
 * Moderator+ - the backend strips it for everyone else, which is why every
 * field here is on an optional sub-object rather than flattened onto
 * `SeasonStatsRow` itself.
 *
 * `flags` is the verdict a moderator should actually look at - two
 * independent booleans, calibrated against a real season, not a raw number
 * to interpret cold. The rest are the evidence behind it, not a second
 * opinion to form: `colorEntropy` and `trajectoryCorrelation` in particular
 * are known-unreliable standalone (see the plan) and are here for context,
 * not for a UI to threshold on its own.
 */
export interface SeasonBehavior {
    colorEntropy: number;
    distinctColors: number;
    sameColorRuns: number;
    runOpportunities: number;
    intervalStdDevMs: number | null;
    reclaimCount: number;
    fastReclaimCount: number;
    reclaimLatencyMeanMs: number | null;
    trajectoryCorrelation: number | null;
    flags: {
        highReclaimRate: boolean;
        lowRunRate: boolean;
    };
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
    /** Moderator+ only - see SeasonBehavior's own doc comment. */
    behavior?: SeasonBehavior;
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

/** The live side's read on a signal - see the backend's `sprtVerdict`
 * (`plans/unsteady-hand-plan.md` Phase 6). `"undecided"` is a real answer,
 * not a rounding of the other two - a fresh account is supposed to read
 * this way until enough placements clear one of the two boundaries. */
export type SprtVerdict = "suspicious" | "ordinary" | "undecided";

interface FlaggedUserRef {
    id: string;
    username: string | null;
    role: UserRole | null;
    avatar: string | null;
}

/** One flagged account in a season still running - `GET
 * /stats/seasons/:id/flagged`'s live branch. There is no Wilson-bound
 * `flags` here: a live season has no persisted row for `flagBehavior` to
 * read, so this is the SPRT verdict instead (see `SeasonBehavior`'s own
 * note on why the two halves exist). */
export interface FlaggedLiveEntry {
    user: FlaggedUserRef;
    sprt: {
        reclaimRate: SprtVerdict;
        runRate: SprtVerdict;
    };
}

/** One flagged account in an already-aggregated season - the same shape as
 * a `SeasonStatsRow`, minus `name`/`endedAt` (carried once on the outer
 * `game`, not per row), plus the player it belongs to. */
export interface FlaggedSeasonEntry
    extends Omit<SeasonStatsRow, "name" | "endedAt"> {
    user: FlaggedUserRef;
}

export interface FlaggedSeason {
    game: {
        id: string;
        name: string;
        status: GameStatus;
        endedAt: number | null;
    };
    live: boolean;
    /** Size of the full flagged set - the flags are computed at read time,
     * not stored, so this counts what `entries` was paged out of. */
    total: number;
    entries: FlaggedLiveEntry[] | FlaggedSeasonEntry[];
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
