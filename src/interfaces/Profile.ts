export interface ProfileInfo {
    id: string;
    username: string;
    tag: string | null;
    role: UserRole;
    karma: number;
    banned: BanInfo | null;
    cooldown: number;
    connections: {
        discord?: {
            visible: boolean;
            username: string;
            id: string;
        };
    };
}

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
