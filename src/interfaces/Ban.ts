import type { BaseResponse } from "./Response";

export interface Ban extends BaseResponse {
    player: string;
    /** Absent when the reader is the banned player themselves. */
    moderator?: string;
    reason: string | null;
    until: number | null;
    revokedAt?: number;
    revokedBy?: string;
}
