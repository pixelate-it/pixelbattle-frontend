import type { NotificationInfo } from "@stores";
import { WebSocketError, WebSocketStatus } from "@interfaces";

export type Events = {
    "socket:status": WebSocketStatus;
    "socket:error": WebSocketError | null;
    "socket:reconnect_attempt": number;
    "socket:metrics": { lastRTT: number; averageRTT: number; jitter: number };
    "socket:pixel": { id: number; color: number };

    "ui:notify": Omit<NotificationInfo, "id">;

    //"canvas:put-pixel": { x: number; y: number; color: AppColor };
};
