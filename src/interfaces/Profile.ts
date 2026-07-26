import type { BaseResponse } from "./Response";

export interface ProfileInfo extends BaseResponse {
    username: string;
    tag: string | null;
    role: UserRole;
    badges: number;
    avatar: string | null;
    banned: string | null;
    connections: {
        discord?: {
            visible: boolean;
            username: string;
            id: string;
        };
    };
}

export type ProfilePatch = Partial<{
    username: string;
    avatar: {
        startX: number;
        startY: number;
        endX: number;
        endY: number;
    } | null;
}>;

export type ProfileSearch = Pick<ProfileInfo, "id" | "role" | "username">[];

export enum UserRole {
    User = 0,
    RESERVED_1 = 1,
    RESERVED_2 = 2,
    RESERVED_3 = 3,
    Academy = 4,
    Moderator = 5,
    Admin = 6,
}
