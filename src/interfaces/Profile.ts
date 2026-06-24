export interface ProfileInfo {
    id: string;
    username: string;
    email?: string;
    tag: string | null;
    role: UserRole;
    badges: number;
    karma: number;
    banned: BanInfo | null;
    connections: {
        discord?: {
            visible: boolean;
            username: string;
            id: string;
        };
    };
}

export type ProfileSearch = Pick<ProfileInfo, "id" | "role" | "username">[];

export enum UserRole {
    User = 0,
    RESERVED_1 = 1,
    RESERVED_2 = 2,
    RESERVED_3 = 3,
    Academy = 4,
    Moderator = 5,
    Admin = 6
}

export interface BanInfo {
    moderatorID: string;
    timeout: number;
    reason: string | null;
}
