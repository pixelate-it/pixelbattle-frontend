import type { BaseResponse } from "./Response";

export interface ProfileInfo extends BaseResponse {
    username: string;
    /**
     * The tag this player belongs to, resolved by the API.
     *
     * An object rather than the bare snowflake this used to be: every consumer
     * wants the name, and testing membership needs the id.
     */
    tag: (BaseResponse & { name: string; colour: string | null }) | null;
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
