export enum WebSocketStatus {
    CONNECTING,
    ACTIVE,
    CLOSED,
    ERRORED,
}

export enum WebSocketError {
    NORMALLY,
    AWAY,
    CONNECTION,
    PROTOCOL,
    INTERNAL,
    DUPLICATE,
    RATELIMITED,
}

export interface WebSocketState {
    status: WebSocketStatus;
    error: WebSocketError | null;
    attempts: number;
}
