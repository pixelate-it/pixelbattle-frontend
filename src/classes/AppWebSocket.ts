import { bus } from "@utils/events";
import { WebSocketError, WebSocketStatus } from "@interfaces";
import { AppColor, AppFetch } from "@classes";
import { Envelope } from "@proto";
import { ConnectionNotificationMap } from "@utils";
import { config } from "@config";

export class AppWebSocket {
    private static connection: WebSocket;
    private static interval: NodeJS.Timeout;
    private static attempts = 0;

    public static connect() {
        bus.emit("socket:status", WebSocketStatus.CONNECTING);
        this.createWebSocket();
        this.setupEventListeners();

        if (this.interval) clearInterval(this.interval);
        this.interval = setInterval(() => {
            if (this.connection.readyState === WebSocket.OPEN) {
                const time = Date.now();
                const id = this.nextId;
                const data = Envelope.encode({
                    id: id,
                    timestamp: time,
                    ping: {
                        senderSendTime: time
                    }
                });
                this.resp.set(id, time);
                this.connection.send(data.finish());
            }
        }, 5000);
    }

    private static _nextId = 0;

    private static get nextId() {
        if (!this._nextId) this._nextId = 0;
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

    private static send(data: Uint8Array) {
        if (this.connection.readyState === WebSocket.OPEN) {
            this.connection.send(data);
        }
    }

    public static async putPixel(id: number, color: AppColor) {
        const data = Envelope.encode({
            id: this.nextId,
            timestamp: Date.now(),
            pixel: {
                id,
                color: color.toNumber()
            }
        });

        if (this.connection.readyState === WebSocket.OPEN) {
            AppWebSocket.send(data.finish());
        }
    }

    private static resp: Map<number, number> = new Map();
    private static rttSamples: number[] = [];

    private static async onMessage(event: MessageEvent) {
        const data = Envelope.decode(new Uint8Array(event.data));

        if (data.pong) {
            const lastRTT = Date.now() - Number(data.pong.senderSendTime!);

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

        if (data.pixel) {
            bus.emit("socket:pixel", {
                id: data.pixel.id!,
                color: data.pixel.color!
            });
        }

        if (data.error) {
            if (ConnectionNotificationMap[data.error.code])
                bus.emit("ui:notify", {
                    ...ConnectionNotificationMap[data.error.code],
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
