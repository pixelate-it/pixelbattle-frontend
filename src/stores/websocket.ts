import { create } from "zustand";
import { type WebSocketState, WebSocketStatus } from "@interfaces";

export interface WebsocketState extends WebSocketState {
    lastRTT: number;
    averageRTT: number;
    jitter: number;
}

/* No actions: `bootstrap/socket.events.ts` is the only writer, and it mirrors
 * the socket's bus events straight in with setState. */
export const useWebsocketStore = create<WebsocketState>(() => ({
    status: WebSocketStatus.CONNECTING,
    attempts: 0,
    error: null,

    lastRTT: -1,
    averageRTT: -1,
    jitter: -1,
}));
