export interface GameInfo {
    name: string;
    ended: boolean;
    cooldown: number;
    online: number;
    canvas: {
        width: number;
        height: number;
    };
}

export interface PatchedGameInfo extends Omit<GameInfo, "canvas" | "online"> {
    width: number;
    height: number;
}
