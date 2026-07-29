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
    colour: string | null;
    memberCount: number;
    /** Epoch ms. */
    createdAt: number;
    /** Only sent to the owner, so a non-owner never sees a queue size. */
    pendingRequests?: number;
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
    /** Epoch ms. */
    createdAt: number;
    user: (BaseResponse & { username: string }) | null;
}

/** A row of GET /pixels/tag - how much canvas each tag currently holds. */
export interface TagStanding {
    id: string;
    /** Null when the tag document is gone; its pixels remain either way. */
    name: string | null;
    colour: string | null;
    count: number;
}

export interface TagLeaderboard {
    pixels: { all: number; used: number; unused: number };
    tags: TagStanding[];
}

export interface TagDraft {
    name: string;
    joinMode?: TagJoinMode;
    colour?: string | null;
}

export type TagEdit = Partial<{
    name: string;
    joinMode: TagJoinMode;
    colour: string | null;
}>;
