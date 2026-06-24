import type { NotificationInfo } from "@stores";
import { WebSocketError, WebSocketStatus } from "@interfaces";

// Soon...
// export enum KeyType {
//     LEFT = 1,
//     RIGHT,
//     UP,
//     DOWN,

//     SNAPSHOT,
//     COLOR_PICK,
//     PUT_PIXEL,
//     OVERLAYS_ALL,
//     OVERLAYS_ONE,
//     OVERLAYS_NOTHING
// }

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

    // "place:key_up": KeyType;
    // "place:key_down": KeyType;
    //"canvas:put-pixel": { x: number; y: number; color: AppColor };
};
