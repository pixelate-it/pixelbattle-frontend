import { create } from "zustand";
import {
    type WebSocketState,
    WebSocketStatus,
    WebSocketError
} from "@interfaces";

export interface WebsocketState extends WebSocketState {
    rtt: number;
    jitter: number;

    setError: (error: WebSocketError | null) => void;
    setStatus: (status: WebSocketStatus) => void;
    addAttempt: () => void;
    clearAttempts: () => void;
}

export const useWebsocketStore = create<WebsocketState>((set, get) => ({
    status: WebSocketStatus.CONNECTING,
    attempts: 0,
    error: null,
    rtt: -1,
    jitter: -1,

    setError: (error) => set({ error }),
    setStatus: (status) => set({ status }),
    addAttempt: () => set((state) => ({ attempts: state.attempts + 1 })),
    clearAttempts: () => set({ attempts: 0 })
}));
