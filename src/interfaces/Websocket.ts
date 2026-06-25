export enum WebSocketStatus {
    CONNECTING,
    ACTIVE,
    CLOSED,
    ERRORED
}

export enum WebSocketError {
    NORMALLY,
    AWAY,
    CONNECTION,
    PROTOCOL,
    INTERNAL
}

export interface WebSocketState {
    status: WebSocketStatus;
    error: WebSocketError | null;
    attempts: number;
}
