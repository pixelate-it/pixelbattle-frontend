import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { WebSocketError, WebSocketStatus } from "@interfaces";
import { AppColor, AppFetch } from "@classes";
import { EnvelopeSchema, ClientMessageSchema } from "@proto";
import { ConnectionNotificationMap } from "@utils";
import { bus } from "@utils/events";
import { solvePoW } from "@utils/pow";
import { config } from "@config";

export class AppWebSocket {
    private static connection: WebSocket;
    private static interval: NodeJS.Timeout;
    private static attempts = 0;
    private static isSolved = false;

    public static connect() {
        this.isSolved = false;

        bus.emit("socket:status", WebSocketStatus.CONNECTING);
        this.createWebSocket();
        this.setupEventListeners();
    }

    private static startPingInterval() {
        if (this.interval) clearInterval(this.interval);
        this.interval = setInterval(() => {
            if (
                this.connection.readyState === WebSocket.OPEN &&
                this.isSolved
            ) {
                const time = Date.now();
                const id = this.nextId;
                this.resp.set(id, time);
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
        }, 5000);
    }

    private static _nextId = 1;

    private static get nextId() {
        if (!this._nextId) this._nextId = 1;
        return this._nextId++;
    }

    private static createWebSocket() {
        const url = new URL("/socket", config.url.api.origin);

        url.protocol = url.protocol.replace("http", "ws");

        this.connection = new WebSocket(url);
    }

    private static setupEventListeners() {
        AppWebSocket.connection.binaryType = "arraybuffer";
        AppWebSocket.connection.onopen = this.onOpen.bind(this);
        AppWebSocket.connection.onmessage = this.onMessage.bind(this);
        AppWebSocket.connection.onclose = this.onClose.bind(this);
        AppWebSocket.connection.onerror = this.onError.bind(this);
    }

    private static send(data: Uint8Array<ArrayBuffer>) {
        if (this.connection.readyState === WebSocket.OPEN && this.isSolved) {
            this.connection.send(data);
        }
    }

    public static async putPixel(id: number, color: AppColor) {
        if (this.connection.readyState === WebSocket.OPEN) {
            AppWebSocket.send(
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

    private static resp: Map<number, number> = new Map();
    private static rttSamples: number[] = [];

    private static async onMessage(event: MessageEvent) {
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
                this.connection.close(1008);
            }

            return;
        }
        const envelope = fromBinary(EnvelopeSchema, new Uint8Array(event.data));
        const payload = envelope.payload;

        if (payload.case === "server") {
            const op = payload.value.op;

            if (op.case === "pong") {
                const lastRTT = Date.now() - Number(op.value.senderSendTime);

                this.rttSamples.push(lastRTT);
                if (this.rttSamples.length > 5) this.rttSamples.shift();

                const averageRTT = Math.round(
                    this.rttSamples.reduce((a, b) => a + b, 0) /
                        this.rttSamples.length
                );

                let jitter = 0;
                if (this.rttSamples.length > 1) {
                    let sumDiff = 0;
                    for (let i = 1; i < this.rttSamples.length; i++) {
                        sumDiff += Math.abs(
                            this.rttSamples[i] - this.rttSamples[i - 1]
                        );
                    }
                    jitter = Math.round(sumDiff / (this.rttSamples.length - 1));
                }

                bus.emit("socket:metrics", { lastRTT, averageRTT, jitter });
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

    private static onOpen() {
        bus.emit("socket:status", WebSocketStatus.ACTIVE);
    }

    private static onError(_: Event) {
        bus.emit("socket:error", WebSocketError.CONNECTION);
        bus.emit("socket:status", WebSocketStatus.CLOSED);

        this.reconnect();
    }

    private static onClose(event: CloseEvent) {
        let error: WebSocketError | null = null;
        let shouldReconnect = false;

        switch (event.code) {
            case 1000:
                return;
            case 1001:
                error = WebSocketError.AWAY;
                return;
            case 1006:
                error = WebSocketError.CONNECTION;
                shouldReconnect = true;
                return;
            case 1008:
                error = WebSocketError.PROTOCOL;
                return;
            case 1011:
                error = WebSocketError.INTERNAL;
                return;
            default:
                error = WebSocketError.CONNECTION;
                shouldReconnect = true;
        }

        bus.emit("socket:status", WebSocketStatus.CLOSED);
        bus.emit("socket:error", error);

        if (shouldReconnect) this.reconnect();
    }

    static get closed() {
        return (
            AppWebSocket.connection.readyState === WebSocket.CLOSED ||
            AppWebSocket.connection.readyState === WebSocket.CLOSING
        );
    }

    public static close() {
        if (this.interval) clearInterval(this.interval);
        if (this.connection) {
            this.connection.onclose = null;
            this.connection.close();
        }
    }

    private static reconnect() {
        if (!this.closed) return;

        this.attempts++;
        if (this.attempts > config.ws.reconnectAttempts) return;

        bus.emit("socket:reconnect_attempt", this.attempts);

        setTimeout(async () => {
            try {
                await AppFetch.refreshToken();
            } catch {}

            this.connect();
        }, config.ws.reconnect);
    }
}
