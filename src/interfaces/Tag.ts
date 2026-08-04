import { UserRole } from "./Profile";
import type { BaseResponse } from "./Response";

/** Mirrors TagJoinMode in the backend's src/modules/tags/entity.ts. */
export enum TagJoinMode {
    /** Anyone may join instantly. */
    Public = 0,
    /** Joining files a request the owner accepts or rejects. */
    Request = 1,
}

export interface Tag extends BaseResponse {
    name: string;
    /** Who founded it. Historical - diverges from `owner` after a transfer. */
    creator: string;
    owner: string;
    /**
     * The owner, embedded by the single-tag endpoint so the view can show a
     * face rather than an id. Absent on list responses.
     */
    ownerUser?: {
        id: string;
        username: string;
        role: UserRole;
        avatar: string | null;
    } | null;
    joinMode: TagJoinMode;
    color: string | null;
    memberCount: number;
    /**
     * Epoch ms. Sent by the server but *not* a stored column - the backend
     * derives it from `id`, which is a snowflake carrying the millisecond it
     * was minted. It therefore can never disagree with `id`, and anything here
     * that needs an age without a `Tag` in hand can decode one the same way
     * (`Snowflake` is in `@shared`) rather than fetching the tag for it.
     */
    createdAt: number;
    /** Only sent to the owner, so a non-owner never sees a queue size. */
    pendingRequests?: number;
    /**
     * Whether *this viewer* has an application outstanding for a request-mode
     * tag, so the join button can offer to withdraw it.
     *
     * Only on the single-tag endpoint, and only for a signed-in reader - absent
     * otherwise, which is not the same as `false`.
     */
    requested?: boolean;
}

export interface TagMember extends BaseResponse {
    username: string;
    role: UserRole;
    avatar: string | null;
}

/** Mirrors TagRequestStatus in the backend. Only Pending is ever listed. */
export enum TagRequestStatus {
    Pending = 0,
    Accepted = 1,
    Rejected = 2,
    Cancelled = 3,
}

export interface TagRequest extends BaseResponse {
    tag: string;
    status: TagRequestStatus;
    /** Epoch ms, derived from `id` the same way `Tag.createdAt` is. */
    createdAt: number;
    user: (BaseResponse & { username: string }) | null;
}

/** A row of GET /pixels/tag - how much canvas each tag currently holds. */
export interface TagStanding {
    id: string;
    /** Null when the tag document is gone; its pixels remain either way. */
    name: string | null;
    color: string | null;
    count: number;
    /**
     * Whether the tag has since been dissolved.
     *
     * Its pixels - and its name - stay on the board, and a disband frees the
     * name immediately, so the same name can hold two rows at once. There is
     * no page left to open for one of these.
     */
    disbanded: boolean;
}

export interface TagLeaderboard {
    pixels: { all: number; used: number; unused: number };
    tags: TagStanding[];
}

export interface TagDraft {
    name: string;
    joinMode?: TagJoinMode;
    color?: string | null;
}

export type TagEdit = Partial<{
    name: string;
    joinMode: TagJoinMode;
    color: string | null;
}>;
