import type { NotificationInfo } from "@stores";
import type { PlaceKeyEvent } from "@utils";
import { WebSocketError, WebSocketStatus, type FillArea } from "@interfaces";
import type { AppImage } from "@classes";
import type { Point } from "pixi.js";

export type Events = {
    "socket:status": WebSocketStatus;
    "socket:error": WebSocketError | null;
    "socket:reconnect_attempt": number;
    "socket:metrics": { lastRTT: number; averageRTT: number; jitter: number };
    "socket:state": {
        name?: string;
        cooldown?: number;
        ended?: boolean;
        online?: number;
    };
    "socket:user": {
        banned?: bigint;
    };
    "socket:pixel": { id: number; color: number };
    "socket:fill": FillArea;

    "ui:notify": Omit<NotificationInfo, "id">;
    "ui:profile_pick": Point;

    "place:key_up": PlaceKeyEvent;
    "place:key_down": PlaceKeyEvent;
    "place:reload": AppImage;
    //"canvas:put-pixel": { x: number; y: number; color: AppColor };
};
