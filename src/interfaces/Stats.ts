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

/**
 * One account the running season's SPRT read flagged, with the evidence
 * behind the verdict - not just the verdict. `GET /stats/seasons/:id/flagged`
 * (Academy+) is the only place this site exposes the bot-detection signals
 * at all: a persisted, Wilson-interval equivalent for a season already over
 * used to also render on a player's own profile, but a moderator can only
 * ever act on the season still running, so a verdict for one already over
 * had nowhere left to be acted on and was retired along with it.
 *
 * `sprt` is the verdict to actually read - `"suspicious"` on at least one of
 * the two is why this account is in the list at all. The rest is the
 * evidence, not a second opinion to form: `colorEntropy` and
 * `trajectoryCorrelation` in particular are known-unreliable standalone (see
 * the plan) and are here for context, not for a UI to threshold on its own.
 */
export interface FlaggedEntry {
    user: FlaggedUserRef;
    colorEntropy: number;
    distinctColors: number;
    sameColorRuns: number;
    runOpportunities: number;
    intervalStdDevMs: number | null;
    reclaimCount: number;
    fastReclaimCount: number;
    reclaimLatencyMeanMs: number | null;
    trajectoryCorrelation: number | null;
    sprt: {
        reclaimRate: SprtVerdict;
        runRate: SprtVerdict;
    };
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
