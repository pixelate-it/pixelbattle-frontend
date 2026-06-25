import type { NotificationInfo } from "@stores";
import type { PlaceKeyEvent } from "@utils";
import { WebSocketError, WebSocketStatus } from "@interfaces";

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

    "ui:notify": Omit<NotificationInfo, "id">;

    "place:key_up": PlaceKeyEvent;
    "place:key_down": PlaceKeyEvent;
    //"canvas:put-pixel": { x: number; y: number; color: AppColor };
};
