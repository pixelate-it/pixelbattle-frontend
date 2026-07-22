import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { WebSocketError, WebSocketStatus } from "@interfaces";
import { AppColor, AppFetch } from "@classes";
import { EnvelopeSchema, ClientMessageSchema } from "@proto";
import { ConnectionNotificationMap, RttTracker } from "@utils";
import { bus } from "@utils/events";
import { solvePoW } from "@utils/pow";
import { config } from "@config";
import { usePlaceStore } from "@stores";

// Instance-based (not static) so tests can construct isolated instances
// instead of sharing one static class's global state across the suite.
// The app itself only ever needs one connection, so `appWebSocket` below
// is the singleton every non-test call site should use.
export class AppWebSocket {
    private connection!: WebSocket;
    private interval!: NodeJS.Timeout;
    private pong: NodeJS.Timeout | null = null;
    private attempts = 0;
    private isSolved = false;
    private rtt = new RttTracker();
    private resp: Map<number, number> = new Map();
    private _nextId = 1;

    public connect() {
        this.isSolved = false;
        this.rtt.reset();

        bus.emit("socket:status", WebSocketStatus.CONNECTING);
        this.createWebSocket();
        this.setupEventListeners();
    }

    private startPingInterval() {
        if (this.interval) clearInterval(this.interval);

        this.ping();
        this.interval = setInterval(() => this.ping(), 5000);
    }

    private ping() {
        if (this.connection.readyState === WebSocket.OPEN && this.isSolved) {
            const time = Date.now();
            const id = this.nextId;
            this.resp.set(id, time);

            this.pong = setTimeout(() => {
                this.connection.close(4000);
            }, 5000);

            this.connection.send(
                toBinary(
                    EnvelopeSchema,
                    create(EnvelopeSchema, {
                        id,
                        timestamp: BigInt(time),
                        payload: {
                            case: "client",
                            value: create(ClientMessageSchema, {
                                op: {
                                    case: "ping",
                                    value: {
                                        senderSendTime: BigInt(time)
                                    }
                                }
                            })
                        }
                    })
                )
            );
        }
    }

    private get nextId() {
        if (!this._nextId) this._nextId = 1;
        return this._nextId++;
    }

    private createWebSocket() {
        const url = new URL("/socket", config.url.api.origin);

        url.protocol = url.protocol.replace("http", "ws");

        this.connection = new WebSocket(url);
    }

    private setupEventListeners() {
        this.connection.binaryType = "arraybuffer";
        this.connection.onopen = this.onOpen.bind(this);
        this.connection.onmessage = this.onMessage.bind(this);
        this.connection.onclose = this.onClose.bind(this);
        this.connection.onerror = this.onError.bind(this);
    }

    private send(data: Uint8Array<ArrayBuffer>) {
        if (this.connection.readyState === WebSocket.OPEN && this.isSolved) {
            this.connection.send(data);
        }
    }

    public async putPixel(id: number, color: AppColor) {
        if (this.connection.readyState === WebSocket.OPEN) {
            this.send(
                toBinary(
                    EnvelopeSchema,
                    create(EnvelopeSchema, {
                        id: this.nextId,
                        timestamp: BigInt(Date.now()),
                        payload: {
                            case: "client",
                            value: create(ClientMessageSchema, {
                                op: {
                                    case: "pixel",
                                    value: { id, color: color.toNumber() }
                                }
                            })
                        }
                    })
                )
            );
        }
    }

    private async onMessage(event: MessageEvent) {
        if (!this.isSolved) {
            try {
                const data =
                    typeof event.data === "string"
                        ? event.data
                        : new TextDecoder().decode(event.data);

                const { challenge, difficulty } = JSON.parse(data);
                const nonce = await solvePoW(challenge, difficulty);

                this.connection.send(JSON.stringify({ nonce }));

                this.isSolved = true;
                this.startPingInterval();
            } catch (err) {
                this.connection.close(4008);
            }

            return;
        }
        const envelope = fromBinary(EnvelopeSchema, new Uint8Array(event.data));
        const payload = envelope.payload;

        if (payload.case === "server") {
            const op = payload.value.op;

            if (op.case === "pong") {
                if (this.pong) {
                    clearTimeout(this.pong);
                    this.pong = null;
                }

                bus.emit(
                    "socket:metrics",
                    this.rtt.record(Number(op.value.senderSendTime))
                );
            }

            if (op.case === "state") {
                bus.emit("socket:state", op.value);
            }

            if (op.case === "user") {
                bus.emit("socket:user", op.value);
            }

            if (op.case === "pixel") {
                bus.emit("socket:pixel", {
                    id: op.value.id,
                    color: op.value.color
                });
            }

            if (op.case === "fill") {
                bus.emit("socket:fill", {
                    startX: op.value.startX,
                    startY: op.value.startY,
                    endX: op.value.endX,
                    endY: op.value.endY,
                    color: op.value.color
                });
            }
        }

        if (payload.case === "error") {
            const code = payload.value.code;

            if (ConnectionNotificationMap[code])
                bus.emit("ui:notify", {
                    ...ConnectionNotificationMap[code],
                    type: "error"
                });
        }
    }

    private onOpen() {
        this.attempts = 0;
        bus.emit("socket:status", WebSocketStatus.ACTIVE);
        usePlaceStore.getState().fetchImage();
    }

    private onError(_: Event) {
        bus.emit("socket:error", WebSocketError.CONNECTION);
        bus.emit("socket:status", WebSocketStatus.CLOSED);
    }

    private onClose(event: CloseEvent) {
        switch (event.code) {
            case 1000:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.DUPLICATE);
                return;
            case 1001:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.AWAY);
                return;
            case 1008:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.PROTOCOL);
                return;
            case 1011:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.INTERNAL);
                return;
            case 4000:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.CONNECTION);
                this.reconnect();
                return;
            case 4008:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.PROTOCOL);
                return;
            default:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.CONNECTION);
                this.reconnect();
        }
    }

    get closed() {
        return (
            this.connection.readyState === WebSocket.CLOSED ||
            this.connection.readyState === WebSocket.CLOSING
        );
    }

    public close() {
        if (this.interval) clearInterval(this.interval);
        if (this.pong) clearTimeout(this.pong);
        if (this.connection) {
            this.connection.onclose = null;
            this.connection.close();
        }
    }

    private reconnect() {
        if (!this.closed) return;

        this._nextId = 1;
        this.attempts++;
        if (this.attempts > config.ws.reconnectAttempts) return;

        bus.emit("socket:reconnect_attempt", this.attempts);

        // Exponential backoff so a real outage doesn't hammer the server at
        // a constant rate for all 10 attempts - doubles each retry, capped
        // at reconnectMaxDelay.
        const delay = Math.min(
            config.ws.reconnect * 2 ** (this.attempts - 1),
            config.ws.reconnectMaxDelay
        );

        setTimeout(async () => {
            try {
                await AppFetch.refreshToken();
            } catch {}

            this.connect();
        }, delay);
    }
}

export const appWebSocket = new AppWebSocket();
