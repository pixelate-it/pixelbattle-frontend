import type { BaseResponse } from "./Response";

export interface Ban extends BaseResponse {
    player: string;
    moderator: string;
    reason: string | null;
    until: number | null;
    revokedAt?: number;
    revokedBy?: string;
}
