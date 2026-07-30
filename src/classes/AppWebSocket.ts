import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { WebSocketError, WebSocketStatus } from "@interfaces";
import { AppColor, AppFetch } from "@classes";
import { EnvelopeSchema, ClientMessageSchema } from "@proto";
import {
    ClientNotificationMap,
    ConnectionNotificationMap,
    RttTracker,
    gameStatusFromProto,
} from "@utils";
import { bus } from "@utils/events";
import { solvePoW } from "@utils/pow";
import { config } from "@config";
import { usePlaceStore, useCooldownStore } from "@stores";
import { SocketCloseCode } from "@protocol";

interface PendingAck {
    resolve: () => void;
    reject: (err: unknown) => void;
    timeout: ReturnType<typeof setTimeout>;
}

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
    private pending: Map<number, PendingAck> = new Map();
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
                this.connection.close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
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
                                        senderSendTime: BigInt(time),
                                    },
                                },
                            }),
                        },
                    }),
                ),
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

    public putPixel(id: number, color: AppColor): Promise<void> {
        // Not ready to send at all (closed, or PoW not solved yet) - nothing
        // will ever come back to correlate an ack against, so resolve as a
        // no-op rather than leaving the caller waiting on a promise that can
        // never settle.
        if (this.connection.readyState !== WebSocket.OPEN || !this.isSolved) {
            return Promise.resolve();
        }

        const reqId = this.nextId;

        return new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(() => {
                this.pending.delete(reqId);
                reject(new Error("pixel ack timeout"));

                // No response in the allotted time means this connection
                // can no longer be trusted to be alive, not just that this
                // one request was slow - same call as the ping/pong timeout
                // above. This triggers a reconnect (onClose), which also
                // cleans up any other requests left stranded on this dead
                // connection via rejectAllPending.
                this.connection.close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
            }, config.ws.ackTimeout);

            this.pending.set(reqId, { resolve, reject, timeout });

            this.send(
                toBinary(
                    EnvelopeSchema,
                    create(EnvelopeSchema, {
                        id: reqId,
                        timestamp: BigInt(Date.now()),
                        payload: {
                            case: "client",
                            value: create(ClientMessageSchema, {
                                op: {
                                    case: "pixel",
                                    value: { id, color: color.toNumber() },
                                },
                            }),
                        },
                    }),
                ),
            );
        });
    }

    private settlePending(correlationId: number | undefined, err: unknown) {
        if (correlationId === undefined) return;

        const entry = this.pending.get(correlationId);
        if (!entry) return;

        clearTimeout(entry.timeout);
        this.pending.delete(correlationId);

        if (err) entry.reject(err);
        else entry.resolve();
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
                this.connection.close(SocketCloseCode.CLIENT_POW_FAILED);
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
                    this.rtt.record(Number(op.value.senderSendTime)),
                );
            }

            if (op.case === "state") {
                const { status, ...state } = op.value;

                // The protobuf enum reserves 0 for UNSPECIFIED and is
                // therefore offset by one from the REST/database numbering the
                // rest of the app uses - translate rather than pass through.
                bus.emit("socket:state", {
                    ...state,
                    status: gameStatusFromProto(status),
                });
            }

            if (op.case === "user") {
                bus.emit("socket:user", op.value);
            }

            if (op.case === "pixel") {
                bus.emit("socket:pixel", {
                    id: op.value.id,
                    color: op.value.color,
                });

                this.settlePending(envelope.correlationId, null);
            }

            if (op.case === "batch") {
                bus.emit("socket:batch", {
                    pixels: op.value.pixels.map((pixel) => ({
                        id: pixel.id,
                        color: pixel.color,
                    })),
                });
            }

            if (op.case === "fill") {
                bus.emit("socket:fill", {
                    startX: op.value.startX,
                    startY: op.value.startY,
                    endX: op.value.endX,
                    endY: op.value.endY,
                    color: op.value.color,
                });
            }

            if (payload.value.cooldown) {
                // Paired with the envelope's own timestamp, so the deadline is
                // read as "this long from when the server sent it" rather than
                // as an instant on a clock we do not share.
                useCooldownStore
                    .getState()
                    .sync(
                        Number(payload.value.cooldown.until),
                        Number(envelope.timestamp),
                    );
            }
        }

        if (payload.case === "error") {
            const code = payload.value.code;

            if (ConnectionNotificationMap[code])
                bus.emit("ui:notify", {
                    ...ConnectionNotificationMap[code],
                    type: "error",
                });

            if (payload.value.details.case === "cooldown") {
                useCooldownStore
                    .getState()
                    .sync(
                        Number(payload.value.details.value.until),
                        Number(envelope.timestamp),
                    );
            }

            this.settlePending(envelope.correlationId, payload.value);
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

    private rejectAllPending() {
        for (const [id, entry] of this.pending) {
            clearTimeout(entry.timeout);
            entry.reject(new Error("connection closed"));
            this.pending.delete(id);
        }
    }

    private onClose(event: CloseEvent) {
        this.rejectAllPending();

        switch (event.code) {
            case SocketCloseCode.DUPLICATE_SESSION:
                // One player, one socket: another tab or browser has taken
                // this session over. Reconnecting would only take it back and
                // leave the two fighting, so this tab stays down - which it
                // used to do in complete silence, looking like the canvas had
                // simply frozen. The notice has no expiry because nothing is
                // coming to replace it; only a reload revives this tab.
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.DUPLICATE);
                bus.emit("ui:notify", {
                    ...ClientNotificationMap.DuplicateSession,
                    type: "error",
                    duration: 0,
                });
                return;
            case 1001:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.AWAY);
                return;
            // Server-side protocol rejections (unacceptable data, malformed
            // payload, policy violation). Every one of these also costs a
            // strike against our IP on the backend, so reconnecting straight
            // into the same rejection is how a single bad frame turns into an
            // escalating anti-bot lockout for the whole address - including
            // any other tab or browser the user has open. Surface it and stop;
            // the condition needs a reload, not a retry.
            case 1003:
            case 1007:
            case 1008:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.PROTOCOL);
                return;
            case 1011:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.INTERNAL);
                return;
            case SocketCloseCode.SERVICE_RESTART:
                // Routine session-lifetime rotation (see the backend's
                // websocket plugin). Expected and harmless, not a
                // connection problem, so no CONNECTION/error status for the
                // user to see - just reconnect.
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.NORMALLY);
                this.reconnect();
                return;
            case SocketCloseCode.CLIENT_ACK_TIMEOUT:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.CONNECTION);
                this.reconnect();
                return;
            case SocketCloseCode.CLIENT_POW_FAILED:
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.PROTOCOL);
                return;
            case SocketCloseCode.LOCKED_OUT:
                // Escalating anti-abuse IP lockout (backend). A reconnect
                // would just be rejected with this same code until the
                // lockout expires (up to ~30min), so don't auto-reconnect on
                // the seconds-scale backoff - surface a distinct "temporarily
                // blocked" toast instead of a misleading "no connection".
                bus.emit("socket:status", WebSocketStatus.CLOSED);
                bus.emit("socket:error", WebSocketError.RATELIMITED);
                bus.emit("ui:notify", {
                    ...ClientNotificationMap.RateLimited,
                    type: "error",
                });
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
        this.rejectAllPending();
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
            config.ws.reconnectMaxDelay,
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
