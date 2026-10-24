import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { WebSocketError, WebSocketStatus } from "@interfaces";
import { AppColor } from "./AppColor";
import { AppFetch } from "./AppFetch";
import { EnvelopeSchema, ClientMessageSchema, ErrorCode } from "@proto";
import {
    ClientNotificationMap,
    ConnectionNotificationMap,
    RttTracker,
    gameStatusFromProto,
    modeStateFromProto,
} from "@utils";
import { bus } from "@utils/events";
import { solvePoW } from "@utils/pow";
import { isPowTimeout } from "@utils/pow/timeout";
import { noteServerTime } from "@utils/serverClock";
import { config } from "@config";
import type { NotificationVar } from "@stores/notifications";
import { useCooldownStore } from "@stores/cooldown";
import { useModesStore } from "@stores/modes";
import { useProfileStore } from "@stores/profile";
import { SocketCloseCode } from "@protocol";

interface PendingAck {
    resolve: () => void;
    reject: (err: unknown) => void;
    timeout: ReturnType<typeof setTimeout>;
}

/* How long a connection has to have lasted for a `TRY_AGAIN` to start its
 * backoff over rather than continue it. */
const TRY_AGAIN_RECOVERED_MS = 60_000;

/* The most a reconnect after a routine rotation (`SERVICE_RESTART`) waits. */
const ROTATION_RECONNECT_JITTER_MS = 500;

/* Closes that must not be retried just because the tab came back into focus.
 *
 * Every one of these costs the address an anti-bot strike on the backend, and
 * the condition behind them is a property of what this client sends, not of
 * the moment it sent it - so a wake-up retry lands in the identical rejection
 * and buys another strike. Three of those lock the whole IP out of the game,
 * every tab and browser on it included, for an escalating stretch of minutes.
 * A tab switch is not a reason to spend one.
 *
 * 1008 belongs here now that it means only a breach (a wrong nonce, a flood
 * from this one socket). It used to be absent because the server also spent it
 * on a proof-of-work the frozen tab never got to answer in time; that, and
 * every other refusal that is not a strike, closes with `TRY_AGAIN` - which
 * assumes a backend that sends it, so the two ship together. */
const NO_RETRY_ON_WAKE = new Set<number>([
    SocketCloseCode.DUPLICATE_SESSION,
    SocketCloseCode.CLIENT_POW_FAILED,
    1003,
    1007,
    1008,
]);

/**
 * A lockout's remaining time, as the toast's `{{duration}}`.
 *
 * Returns the key rather than the translated phrase for the same reason the
 * notification itself is a key: resolving it here freezes it. A lockout arrives
 * during a reconnect storm, which is exactly when the catalog may not have
 * loaded yet - `t()` would hand back its own key and bake `notifications.count_sec`
 * into the middle of a sentence the card goes on to translate correctly around
 * it. Resolved at render (`Notification`), it also follows a locale switch made
 * while the toast is still up.
 */
function humanizeDuration(ms: number): NotificationVar {
    const seconds = Math.ceil(ms / 1000);

    if (seconds < 60)
        return { key: "notifications.count_sec", vars: { count: seconds } };

    return {
        key: "notifications.count_min",
        vars: { count: Math.ceil(seconds / 60) },
    };
}

// Instance-based (not static) so tests can construct isolated instances
// instead of sharing one static class's global state across the suite.
// The app itself only ever needs one connection, so `appWebSocket` below
// is the singleton every non-test call site should use.
export class AppWebSocket {
    private connection!: WebSocket;
    private interval!: NodeJS.Timeout;
    private pong: NodeJS.Timeout | null = null;
    private retry: ReturnType<typeof setTimeout> | null = null;
    private attempts = 0;
    private isSolved = false;
    /**
     * Solved, and the server's first message not seen yet.
     *
     * That first message is the full `GameState` the server sends from
     * `register()`, in the same turn as it subscribes the socket to the
     * canvas topic - so its timestamp is the moment from which every
     * placement reaches this client. The snapshot is synced against that
     * moment rather than fetched when the socket opens: one fetched at the
     * open, before the handshake, was missing whatever was published until
     * the subscription, and nothing ever brought it back.
     */
    private awaitingSubscription = false;
    /** When the current connection solved its handshake, or 0. */
    private solvedAt = 0;
    /** `TRY_AGAIN` closes in a row - see that case in `onClose`. */
    private tryAgainStreak = 0;
    private rtt = new RttTracker();
    private pending: Map<number, PendingAck> = new Map();
    /**
     * Aborts the handshake solve of whichever socket armed it.
     *
     * A challenge belongs to one connection and is worthless to any other, so
     * everything that ends a connection cancels it (`clearTimers`).
     */
    private pow: AbortController | null = null;
    private _nextId = 1;
    /** Whether the "you are offline" notice has already been shown. */
    private warned = false;
    /**
     * The code of a close this client deliberately did not retry, or null
     * when the last close is being retried.
     *
     * Set for every close and cleared by whichever branch decides to retry.
     * What it guards is the wake-ups below: coming back to the tab is worth a
     * fresh attempt at almost any of these - a socket rejected while the tab
     * was frozen (the handshake cannot be solved inside the server's window
     * when the main thread runs once a minute) is dead for no reason that
     * still holds. A duplicate session is the exception, since the point of
     * staying down is not to take the session back from the tab that has it.
     */
    private declined: number | null = null;
    /**
     * When the backend's IP lockout is expected to expire, or 0 when this
     * client is not serving one. Retries before then are refused by the server
     * anyway, so the only thing they achieve is a second copy of the toast.
     */
    private lockedUntil = 0;
    /** Whether this connection has already spent its one re-auth attempt. */
    private reauthorized = false;
    /**
     * When the last re-auth was started, across connections.
     *
     * The per-connection flag alone bounds nothing if the refresh keeps
     * succeeding and the new socket keeps coming up unauthenticated: each
     * fresh connection would arrive with a fresh attempt, and every click
     * would buy a reconnect.
     */
    private lastReauth = 0;
    /**
     * Set by close() and cleared by connect(), so a retry already waiting out
     * its delay can tell it was cancelled.
     *
     * reconnect()'s setTimeout callback clears `this.retry` as its first line
     * - so close() calling clearTimeout on it moments later, while the
     * callback is itself mid-await on the refresh race, finds nothing left to
     * cancel and this.connect() runs anyway. Left unguarded that opens a
     * socket with no wake/online listeners (close() already removed those),
     * right after whatever called close() - an unmount, cleanup() during
     * bootstrap's own HMR guard - asked for the connection to be gone.
     */
    private destroyed = false;
    /**
     * Whether an attempt is past its delay and already on its way to
     * `connect()`, which `this.retry` deliberately cannot say.
     *
     * reconnect()'s callback nulls `this.retry` as its first line and then
     * awaits the token refresh - up to `refreshTimeout` of real suspension
     * whenever the token actually needs refreshing, which is exactly the
     * moment `online` fires. Both guards that exist to stop a second attempt
     * (`wake()`'s and `reconnect()`'s own) read that null as "nothing
     * scheduled" and arm another one, so two callbacks come out of the same
     * refresh and call `connect()` one after the other. The first socket is
     * then unreachable through `this.connection` and nothing ever closes it -
     * a WebSocket does not close because a reference was dropped - leaving two
     * live connections under one session for the backend to pick between.
     */
    private connecting = false;

    constructor() {
        /* A socket that dropped while the tab was in the background - or
         * while the machine was asleep or off the network - is the case the
         * backoff loop is worst at: it can burn every attempt against a
         * network that isn't there yet and then sit dead until a reload. Both
         * of these say "conditions just changed", so treat them as a free
         * attempt rather than waiting out the current delay. */
        this.listenForWake();
    }

    /** Whether the wake-up listeners are currently attached. */
    private wakeListening = false;

    /**
     * Idempotent, and called from connect() as well as the constructor:
     * close() takes the listeners down, and an instance that is connected
     * again afterwards (bootstrap's cleanup on a remount, then bootstrap
     * again) otherwise went on without them - so a close that leaves recovery
     * to the wake-ups (AWAY) left the socket dead until a reload.
     */
    private listenForWake() {
        if (this.wakeListening || typeof window === "undefined") return;

        window.addEventListener("online", this.wake);
        document.addEventListener("visibilitychange", this.onVisible);
        this.wakeListening = true;
    }

    private wake = () => {
        if (!this.connection || !this.closed) return;
        // An attempt that has already started is not worth pre-empting: it is
        // no longer waiting on a delay chosen for conditions that have since
        // changed, it is waiting on the refresh, and re-arming behind it is
        // what opens the second socket.
        if (this.connecting) return;
        if (this.declined !== null && NO_RETRY_ON_WAKE.has(this.declined))
            return;
        // Serving a lockout: the retry that ends it is already scheduled for
        // the moment it expires.
        if (Date.now() < this.lockedUntil) return;

        /* A retry already waiting is re-armed rather than left alone: its
         * delay was chosen for conditions that have just changed, and up to
         * reconnectMaxDelay of it can still be ahead. */
        if (this.retry) {
            clearTimeout(this.retry);
            this.retry = null;
        }

        // A fresh chance, not a continuation: reset the backoff so this is an
        // immediate retry.
        this.attempts = 0;
        this.reconnect(0);
    };

    private onVisible = () => {
        if (document.visibilityState === "visible") this.wake();
    };

    /**
     * Whether an unauthenticated refusal is worth trying to recover from.
     *
     * Only when the page holds a session: a visitor who genuinely is not
     * signed in should be told so, and there is nothing to refresh for them.
     */
    private canReauthorize() {
        if (this.reauthorized) return false;
        if (Date.now() - this.lastReauth < config.ws.reauthCooldown)
            return false;

        return Boolean(useProfileStore.getState().user);
    }

    /**
     * Refreshes the access token and reconnects to present it.
     *
     * A connection's identity is fixed at the upgrade, so a socket that opened
     * with an expired cookie stays unauthenticated however fresh the cookie
     * becomes afterwards - only a new connection can pick the session back up.
     * This is how the page gets there on its own: the token expires while the
     * tab is open, a rotation or a wake-up reconnects, and the refresh that
     * reconnect races (`refreshTimeout`) loses. The socket then looks perfectly
     * healthy and refuses every placement.
     *
     * Refreshing *before* the close is the point - the reconnect runs its own
     * refresh, but racing it is what put us here.
     */
    private async reauthorize() {
        this.reauthorized = true;
        this.lastReauth = Date.now();

        /* The socket that was refused, never its successor: a rotation or a
         * dropped connection during the refresh leaves `this.connection`
         * pointing at a fresh socket, which opened with the refreshed cookie
         * and has no reason to be closed. */
        const socket = this.connection;

        /* The placement provably never happened, so the optimistic cooldown
         * the click started should not outlive it. */
        useCooldownStore.getState().cancel();

        try {
            await AppFetch.refreshToken();
        } catch {
            /* Only when the refresh actually refused the credentials, which
             * is the one case that clears the profile. A rate-limited or
             * failed-outright refresh says nothing about the session, and
             * telling a player who is still signed in that they are not is
             * how a blip on the network read as being logged out. */
            if (!useProfileStore.getState().user) {
                bus.emit("ui:notify", {
                    ...ConnectionNotificationMap[ErrorCode.USER_NOT_FOUND],
                    type: "error",
                });

                return;
            }

            /* The session is still believed alive, so this refusal said
             * nothing about it - a 429, a gateway, a blip. Nothing has been
             * recovered and the socket still carries the stale identity, so
             * the attempt must not count: latched, `canReauthorize()` is false
             * for the rest of this connection's life, and since ping/pong does
             * not depend on the identity, nothing closes the socket either -
             * every placement is refused until an unrelated reconnect happens
             * to come along. `lastReauth`/`reauthCooldown` still bounds how
             * often the next attempt may be made. */
            this.reauthorized = false;

            return;
        }

        // Nothing to reconnect if it has since gone on its own; whatever
        // replaced it opened with the refreshed cookie anyway.
        if (socket.readyState === WebSocket.OPEN)
            socket.close(SocketCloseCode.CLIENT_REAUTH);
    }

    public connect() {
        this.destroyed = false;
        this.connecting = false;
        this.isSolved = false;
        this.awaitingSubscription = false;
        /* Per connection: a `TRY_AGAIN` asks whether *the one that closed*
         * lasted, and a refusal before any solve must not be read against a
         * solve from a connection long gone - that reset the streak on every
         * retry, and the backoff never grew. */
        this.solvedAt = 0;
        this.reauthorized = false;
        this.rtt.reset();
        /* Nothing outstanding can be answered by the socket about to be
         * opened: an ack is correlated per connection, and `_nextId` restarts
         * at 1 here, so a leftover entry would also be overwritten in the map
         * by the first placement of the new connection - losing its timeout,
         * which then fires against a healthy socket and closes it.
         *
         * They are usually cleared by onClose already. What reaches here are
         * the ones whose close took the superseded branch: a socket left
         * CLOSING long enough (the server owes a close frame) for a wake-up to
         * reconnect past it. */
        this.rejectAllPending();
        /* Timers belong to the connection that armed them. Left running, the
         * previous socket's ping loop and pong deadline both fire against
         * `this.connection` - which by then is this new socket - and the
         * deadline closes it a few seconds in, which reads exactly like the
         * server dropping every reconnect. */
        this.clearTimers();
        this.listenForWake();

        bus.emit("socket:status", WebSocketStatus.CONNECTING);
        this.createWebSocket();
        this.setupEventListeners();
    }

    /**
     * Drops everything armed for the current connection: its timers, and the
     * handshake solve its challenge started.
     */
    private clearTimers() {
        if (this.interval) clearInterval(this.interval);
        if (this.pong) clearTimeout(this.pong);

        this.pong = null;

        this.pow?.abort();
        this.pow = null;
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

            /* One deadline outstanding at a time, and the ping that armed it
             * is not allowed to postpone it: only a pong clears it. Rearming
             * on every tick would push it back forever, since the interval and
             * the deadline are the same 5s and the interval - created first -
             * always fires first. Nor is it left to pile up: a second timer
             * outlives the socket it was armed for and closes whatever has
             * replaced it by the time it fires, which is a reconnect loop that
             * kills every connection it establishes. */
            if (!this.pong) {
                const socket = this.connection;

                this.pong = setTimeout(() => {
                    this.pong = null;
                    // The socket this ping went out on, never its successor.
                    socket.close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
                }, 5000);
            }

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
        const url = new URL("/socket", config.url.socket.origin);

        url.protocol = url.protocol.replace("http", "ws");

        this.connection = new WebSocket(url);
    }

    private setupEventListeners() {
        const socket = this.connection;

        this.connection.binaryType = "arraybuffer";
        this.connection.onopen = () => this.onOpen(socket);
        this.connection.onmessage = this.onMessage.bind(this);
        this.connection.onclose = this.onClose.bind(this);
        this.connection.onerror = this.onError.bind(this);
    }

    private send(data: Uint8Array<ArrayBuffer>) {
        if (this.connection.readyState === WebSocket.OPEN && this.isSolved) {
            this.connection.send(data);
        }
    }

    public putPixel(
        point: { x: number; y: number },
        color: AppColor,
    ): Promise<void> {
        /* Not ready to send at all (closed, or PoW not solved yet) - nothing
         * will ever come back to correlate an ack against. Rejected rather
         * than resolved: the caller has already drawn the pixel and started
         * the cooldown, and resolving read as a placement that went through,
         * so neither was ever undone for a pixel the server never saw. A plain
         * Error, so the caller treats it as "no answer" and cancels the
         * cooldown rather than waiting for a server-issued one. */
        if (!this.ready) {
            return Promise.reject(new Error("Socket not ready"));
        }

        const reqId = this.nextId;
        /* The socket this placement goes out on, never its successor - the
         * same capture the pong deadline makes, and for the same reason. A
         * close that lands while `this.connection` has already moved on (a
         * socket left CLOSING long enough for a wake-up to reconnect past it)
         * takes onClose's superseded branch, which does not reject this entry,
         * so the timeout below outlives the connection it belongs to. Closing
         * `this.connection` from here then kills a healthy replacement. */
        const socket = this.connection;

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
                socket.close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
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
                                    value: {
                                        x: point.x,
                                        y: point.y,
                                        color: color.toNumber(),
                                    },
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
        // A socket that has already been replaced can still deliver a queued
        // frame; acting on it would drive the live connection's state.
        const socket = event.target as WebSocket;
        if (socket !== this.connection) return;

        if (!this.isSolved) {
            /* Held locally as well as on the instance: `clearTimers()` nulls
             * the field as it aborts, and the catch below still has to tell a
             * cancelled solve from a challenge that never parsed. */
            let pow: AbortController | null = null;

            try {
                const data =
                    typeof event.data === "string"
                        ? event.data
                        : new TextDecoder().decode(event.data);

                const { challenge, difficulty } = JSON.parse(data);

                pow = this.pow = new AbortController();
                const nonce = await solvePoW(challenge, difficulty, pow.signal);

                /* Solving can take up to solvePoW's own budget, and a
                 * reconnect (a dropped connection, a wake-up) can replace
                 * `this.connection` while it runs. Without this, the nonce for
                 * `socket`'s challenge went to whichever socket is live by the
                 * time solving finishes, and a solve failure closed it for an
                 * error that was never its own - `CLIENT_POW_FAILED` on a
                 * healthy connection, which this client never retries.
                 *
                 * `destroyed` is the same check for the case where nothing
                 * replaced it: close() cannot unwind a solve already awaited
                 * here, and without this the handshake completed against a torn
                 * down instance and armed a 5s ping loop that no later call can
                 * reach - clearTimers() is only reachable from connect() (which
                 * close() blocks) and onClose (which it has unbound). */
                if (this.destroyed || socket !== this.connection) return;

                socket.send(JSON.stringify({ nonce }));

                this.isSolved = true;
                this.awaitingSubscription = true;
                this.solvedAt = Date.now();
                /* Cleared here rather than in onOpen: a socket that opens and
                 * then dies during the handshake has not recovered anything,
                 * and counting it as a success turns a bounded backoff into an
                 * endless fast loop. */
                this.attempts = 0;
                this.warned = false;
                this.startPingInterval();
            } catch (err) {
                /* A solve this client cancelled is not a failed one - closing
                 * on it would spend a `CLIENT_POW_FAILED` (a close this client
                 * never retries, and a strike against the address on the
                 * backend) on a connection that was already being taken down. */
                if (this.destroyed || pow?.signal.aborted) return;

                /* Out of time is not a failure to close on: the server's
                 * window started before ours did, so it is closing this
                 * socket with `TRY_AGAIN` - which is retried - at about this
                 * moment anyway. `CLIENT_POW_FAILED` is never retried, and a
                 * slow phone at a high difficulty used to land here and stay
                 * dead until it was reloaded. */
                if (isPowTimeout(err)) return;

                if (socket === this.connection)
                    socket.close(SocketCloseCode.CLIENT_POW_FAILED);
            }

            return;
        }

        try {
            this.onServerMessage(event);
        } catch (err) {
            // A frame this build cannot decode (a corrupted payload, a
            // schema drift) must not become an unhandled rejection - onmessage
            // is never awaited by the WebSocket API, so nothing else would
            // ever catch it.
        }
    }

    private onServerMessage(event: MessageEvent) {
        const envelope = fromBinary(EnvelopeSchema, new Uint8Array(event.data));
        const payload = envelope.payload;

        noteServerTime(Number(envelope.timestamp));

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
                const { status, modes, ...state } = op.value;

                // The protobuf enum reserves 0 for UNSPECIFIED and is
                // therefore offset by one from the REST/database numbering the
                // rest of the app uses - translate rather than pass through.
                bus.emit("socket:state", {
                    ...state,
                    status: gameStatusFromProto(status),
                    modes: modes.map((mode) =>
                        modeStateFromProto(mode, Number(envelope.timestamp)),
                    ),
                    serverNow: Number(envelope.timestamp),
                });

                /* After the state, not before: a resync it starts itself has
                 * to see the new window first. See `awaitingSubscription`. */
                if (this.awaitingSubscription) {
                    this.awaitingSubscription = false;
                    bus.emit("socket:subscribed", {
                        serverNow: Number(envelope.timestamp),
                    });
                }
            }

            if (op.case === "user") {
                bus.emit("socket:user", {
                    ...op.value,
                    /* The deadline is in the server's clock, so it needs the
                     * envelope's timestamp alongside it for the same reason
                     * the ack's does - nothing downstream can re-anchor it
                     * once the two are separated. */
                    serverNow: envelope.timestamp,
                });
            }

            if (op.case === "pixel") {
                bus.emit("socket:pixel", {
                    x: op.value.x,
                    y: op.value.y,
                    color: op.value.color,
                });

                this.settlePending(envelope.correlationId, null);
            }

            if (op.case === "batch") {
                bus.emit("socket:batch", {
                    pixels: op.value.pixels.map((pixel) => ({
                        x: pixel.x,
                        y: pixel.y,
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

            if (op.case === "territory") {
                /* Ids as strings, the way the HTTP map carries them, so the
                 * two can be compared without converting at every lookup. */
                bus.emit("socket:territory", {
                    sampledAt: Number(op.value.sampledAt),
                    changed: op.value.changed.map((sector) => ({
                        x: sector.x,
                        y: sector.y,
                        holder:
                            sector.holder === undefined
                                ? null
                                : sector.holder.toString(),
                    })),
                });
            }

            if (payload.value.cooldown) {
                /* Paired with the envelope's own timestamp, so the deadline is
                 * read as "this long from when the server sent it" rather than
                 * as an instant on a clock we do not share.
                 *
                 * Authoritative: this rides on the correlated ack for the
                 * placement we just made, so it is the truth about that
                 * placement in both directions. Our own guess was made before
                 * the server had a say, and may well have been too long. */
                useCooldownStore
                    .getState()
                    .sync(
                        Number(payload.value.cooldown.until),
                        Number(envelope.timestamp),
                        { authoritative: true },
                    );
            }
        }

        if (payload.case === "error") {
            const code = payload.value.code;

            /* An unauthenticated socket under a signed-in page: recoverable,
             * and worth recovering silently rather than telling a player who is
             * demonstrably logged in that they are not. */
            if (code === ErrorCode.USER_NOT_FOUND && this.canReauthorize()) {
                this.settlePending(envelope.correlationId, payload.value);
                void this.reauthorize();

                return;
            }

            /* The ban this page did not know about - issued while the socket
             * was down, so `UserState.banned` never reached it. The profile is
             * re-read for the ban itself (its id, its end), which is what
             * every other "you are banned" surface reads, and what stops the
             * placer from sending the next click at all. */
            if (code === ErrorCode.USER_BANNED)
                void useProfileStore.getState().fetch();

            /* Falls back rather than staying silent: a code this build has no
             * copy for is either a newer server's or the generic one it sends
             * when a handler failed outright, and both end with the pixel
             * reverting on screen. Without a word for it that reads as the
             * click never having registered. */
            const copy =
                ConnectionNotificationMap[code] ??
                ConnectionNotificationMap[ErrorCode.UNSPECIFIED];

            if (copy)
                bus.emit("ui:notify", {
                    ...copy,
                    type: "error",
                });

            if (payload.value.details.case === "cooldown") {
                // Also authoritative: a refusal names the deadline that
                // refused us, which is as much an answer about this placement
                // as an ack is.
                useCooldownStore
                    .getState()
                    .sync(
                        Number(payload.value.details.value.until),
                        Number(envelope.timestamp),
                        { authoritative: true },
                    );
            }

            if (payload.value.details.case === "palette") {
                /* The refusal carries the set that refused us, so a palette
                 * that has drifted - a tab open from before the season
                 * started, a mode switched on while this client was asleep -
                 * corrects itself here rather than letting the player keep
                 * picking colors that cannot land. */
                useModesStore
                    .getState()
                    .setPaletteColors([...payload.value.details.value.colors]);
            }

            if (payload.value.details.case === "bounds") {
                /* Likewise the window that refused us: a resize this page
                 * missed is taken from here, through the same path a
                 * broadcast takes, instead of leaving the player clicking
                 * against edges that are no longer there. */
                const { width, height, minX, minY } =
                    payload.value.details.value;
                bus.emit("info:canvas", { width, height, minX, minY });
            }

            this.settlePending(envelope.correlationId, payload.value);
        }
    }

    private onOpen(socket: WebSocket) {
        /* The same check onMessage/onClose/onError make, and the one handler
         * that was missing it. An orphaned socket that opens after being
         * superseded would otherwise report the app as connected off a
         * connection nothing else is using, and spend a snapshot fetch on it.
         *
         * Taken from the binding rather than from `event.target`, because
         * `open` is the one event this class has no other use for - there is
         * nothing to read off it, and a handler that needs no event should not
         * be the reason one has to exist. */
        if (socket !== this.connection) return;

        /* No snapshot fetch here any more: one taken before the handshake
         * predates the subscription, and what was published in between was
         * in neither it nor the stream. It is taken once the server's first
         * message says the socket is subscribed - see `awaitingSubscription`
         * and `socket:subscribed`. */
        bus.emit("socket:status", WebSocketStatus.ACTIVE);
    }

    private onError(event: Event) {
        if (event.target !== this.connection) return;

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
        // The close of a socket already superseded by a newer one - its
        // reconnect has happened. Reacting again would schedule a second,
        // parallel connection attempt.
        if (event.target !== this.connection) return;

        this.rejectAllPending();
        /* Nothing armed by the connection that just died may outlive it - the
         * pong deadline in particular, which would otherwise close the socket
         * that replaces it. */
        this.clearTimers();
        this.isSolved = false;
        this.awaitingSubscription = false;
        this.declined = event.code;

        // Every branch below reports the same terminal status regardless of
        // which close code got it there - only the error reason, any notice,
        // and whether to retry differ.
        bus.emit("socket:status", WebSocketStatus.CLOSED);

        switch (event.code) {
            case SocketCloseCode.DUPLICATE_SESSION:
                // One player, one socket: another tab or browser has taken
                // this session over. Reconnecting would only take it back and
                // leave the two fighting, so this tab stays down - which it
                // used to do in complete silence, looking like the canvas had
                // simply frozen. The notice has no expiry because nothing is
                // coming to replace it; only a reload revives this tab.
                bus.emit("socket:error", WebSocketError.DUPLICATE);
                bus.emit("ui:notify", {
                    ...ClientNotificationMap.DuplicateSession,
                    type: "error",
                    duration: 0,
                });
                return;
            case 1001:
                // "Going away" - an edge or a server restarting, not the
                // player. It used to stop here for good, which is what a
                // deploy or a tunnel recycling a connection looked like.
                // (When it is this page unloading, nothing is left to run
                // the retry.) A plain 1000 falls to the default branch for
                // the same reason, now that a duplicate session has a code
                // of its own.
                bus.emit("socket:error", WebSocketError.AWAY);
                this.reconnect();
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
                bus.emit("socket:error", WebSocketError.PROTOCOL);
                return;
            case SocketCloseCode.TRY_AGAIN: {
                // Refused for something that is not this client's doing - a
                // proof of work that ran out of time, a crowd behind the same
                // address, a slow backend - and not a strike. These used to
                // arrive as 1008 and stop this tab for good.
                //
                // Backed off on a streak of its own rather than `attempts`,
                // which a solved handshake resets: the address-wide limit and
                // the backlog close sockets that *did* solve, so `attempts`
                // read 1 every time and a tab behind a busy NAT came back
                // every 2.5s for ever. Jittered, so a crowd closed together
                // does not return together. A connection that lasted counts
                // as recovered.
                const lasted =
                    this.solvedAt > 0 &&
                    Date.now() - this.solvedAt > TRY_AGAIN_RECOVERED_MS;
                this.tryAgainStreak = lasted ? 1 : this.tryAgainStreak + 1;

                const backoff = Math.min(
                    config.ws.reconnect * 2 ** (this.tryAgainStreak - 1),
                    config.ws.reconnectMaxDelay,
                );

                bus.emit("socket:error", WebSocketError.CONNECTION);
                this.reconnect(backoff * (0.5 + Math.random() * 0.5));
                return;
            }
            case 1011:
                // A server-side internal error, not a protocol breach this
                // client committed - there is no strike to avoid repeating,
                // so this gets the same automatic retry as an unrecognized
                // code (the default branch) rather than being left to die
                // until an unrelated wake-up happens to retry it.
                bus.emit("socket:error", WebSocketError.INTERNAL);
                this.reconnect();
                return;
            case SocketCloseCode.SERVICE_RESTART:
                // Routine session-lifetime rotation (see the backend's
                // websocket plugin). Expected and harmless, not a
                // connection problem, so no CONNECTION/error status for the
                // user to see - just reconnect. At once rather than after the
                // 2.5s backoff base: every second down is a second of live
                // pixels this client does not see, and the server already
                // spreads rotations out, so a fraction of a second of jitter
                // is all the spacing this needs.
                bus.emit("socket:error", WebSocketError.NORMALLY);
                this.reconnect(Math.random() * ROTATION_RECONNECT_JITTER_MS);
                return;
            case SocketCloseCode.CLIENT_ACK_TIMEOUT:
                bus.emit("socket:error", WebSocketError.CONNECTION);
                this.reconnect();
                return;
            case SocketCloseCode.CLIENT_REAUTH:
                /* This client closing to present a refreshed token (see
                 * reauthorize). Nothing went wrong, so no connection error -
                 * the same treatment as the server's own rotation. */
                bus.emit("socket:error", WebSocketError.NORMALLY);
                this.reconnect();
                return;
            case SocketCloseCode.CLIENT_POW_FAILED:
                bus.emit("socket:error", WebSocketError.PROTOCOL);
                return;
            case SocketCloseCode.LOCKED_OUT: {
                /* Escalating anti-abuse IP lockout (backend). A reconnect is
                 * rejected with this same code until it expires, so the
                 * seconds-scale backoff has nothing to offer - but the server
                 * puts the remaining milliseconds in the close reason, and one
                 * retry timed to that is the difference between the game coming
                 * back on its own and a tab that stays dead until the player
                 * happens to reload. Retries made while locked out are ignored
                 * by the backend's strike counter, so being a moment early
                 * costs nothing. */
                const remaining = Number(event.reason);
                const known = Number.isFinite(remaining) && remaining > 0;

                bus.emit("socket:error", WebSocketError.RATELIMITED);
                bus.emit("ui:notify", {
                    ...ClientNotificationMap.RateLimited,
                    ...(known && {
                        message:
                            "notifications.the_connection_will_come_back_in_duration",
                        vars: { duration: humanizeDuration(remaining) },
                    }),
                    type: "error",
                });

                if (known) {
                    this.lockedUntil = Date.now() + remaining;
                    // Not counted against the backoff: this delay was dictated
                    // by the server, and the attempt after it is the first real
                    // one this client gets to make.
                    this.attempts = 0;
                    this.reconnect(remaining + 1000);
                }

                return;
            }
            default:
                bus.emit("socket:error", WebSocketError.CONNECTION);
                this.reconnect();
        }
    }

    get closed() {
        // `connection` is only assigned inside connect(), which bootstrap()
        // calls after its own fetches settle - `<Place>` mounts from its own
        // effect and can race that, so a tap on the canvas before connect()
        // has ever run reached this getter with nothing to read.
        if (!this.connection) return true;

        return (
            this.connection.readyState === WebSocket.CLOSED ||
            this.connection.readyState === WebSocket.CLOSING
        );
    }

    /**
     * Open *and* past the proof-of-work handshake - the only state a
     * placement can actually be sent in. `closed` alone is false for the
     * whole of the handshake, which can take a while at a high difficulty.
     */
    get ready() {
        return (
            !!this.connection &&
            this.connection.readyState === WebSocket.OPEN &&
            this.isSolved
        );
    }

    public close() {
        this.destroyed = true;

        if (typeof window !== "undefined") {
            window.removeEventListener("online", this.wake);
            document.removeEventListener("visibilitychange", this.onVisible);
        }
        this.wakeListening = false;

        this.clearTimers();
        if (this.retry) clearTimeout(this.retry);
        this.retry = null;
        /* An attempt mid-refresh is already guarded by `destroyed`, which it
         * re-checks before connecting - this only stops the flag outliving the
         * teardown and blocking the next reconnect() after a fresh connect(). */
        this.connecting = false;
        this.rejectAllPending();
        /* Nothing this socket still has queued may run: a frame delivered after
         * the close - the handshake challenge in particular - would otherwise
         * find `this.connection` still pointing at it, pass every "is this
         * still the live socket" guard, and go on to arm the ping loop on an
         * instance that has been told to shut down. */
        this.isSolved = false;
        if (this.connection) {
            this.connection.onopen = null;
            this.connection.onmessage = null;
            this.connection.onclose = null;
            this.connection.onerror = null;
            this.connection.close();
        }
    }

    private reconnect(delayOverride?: number) {
        if (!this.closed) return;
        // Already waiting on one. Without this, a wake-up landing on top of a
        // scheduled retry opens two sockets, and the server closes the older
        // of the two as a duplicate session - which this client treats as
        // final.
        if (this.retry) return;
        // And one that has stopped waiting but not yet connected - see
        // `connecting`, which covers the window `retry` cannot.
        if (this.connecting) return;

        this.declined = null;
        this._nextId = 1;
        this.attempts++;

        /* Exponential backoff so a real outage doesn't hammer the server at a
         * constant rate - doubles each retry, capped at reconnectMaxDelay.
         *
         * Past reconnectAttempts it keeps going at that cap rather than
         * stopping: giving up left the tab with a dead socket and no way back
         * short of a reload, and the outage it was protecting against is
         * exactly when a page reload isn't going to help either. Only the
         * pace is bounded, not the number of tries. */
        const exhausted = this.attempts > config.ws.reconnectAttempts;
        const delay =
            delayOverride ??
            Math.min(
                exhausted
                    ? config.ws.reconnectMaxDelay
                    : config.ws.reconnect * 2 ** (this.attempts - 1),
                config.ws.reconnectMaxDelay,
            );

        bus.emit("socket:reconnect_attempt", this.attempts);

        /* Said once per outage, at the point where the quick retries are
         * spent: by then this is no longer a blip, and the canvas going quiet
         * with the toolbar still lit is otherwise unexplained. */
        if (exhausted && !this.warned) {
            this.warned = true;
            bus.emit("ui:notify", {
                ...ClientNotificationMap.NoConnection,
                type: "error",
            });
        }

        this.retry = setTimeout(async () => {
            this.retry = null;
            this.connecting = true;

            try {
                /* Bounded: this runs before every attempt, and a request that
                 * hangs (a captive portal, a proxy holding the socket open)
                 * would strand the reconnect with nothing scheduled behind
                 * it. A stale token only costs an unauthenticated socket, so
                 * connecting anyway beats not connecting.
                 *
                 * Skipped when the token is known to have life left in it,
                 * and failing that when one succeeded a moment ago: this runs
                 * before every attempt, so an outage that drops the socket
                 * over and over spent a request per attempt on a token good
                 * for fifteen minutes - and the route's per-IP budget is
                 * shared by every device in the household. */
                await Promise.race([
                    AppFetch.ensureFreshToken(config.ws.refreshMinInterval),
                    new Promise((resolve) =>
                        setTimeout(resolve, config.ws.refreshTimeout),
                    ),
                ]);
            } catch {}

            /* close() may have run while the refresh above was in flight -
             * it clears `this.retry` too, so by the time it gets here there
             * is nothing left to cancel except this check. Connecting anyway
             * would open a socket with none of the wake/online listeners
             * close() just removed, right after being told to shut down. */
            if (this.destroyed) {
                this.connecting = false;
                return;
            }

            this.connect();
        }, delay);
    }
}

export const appWebSocket = new AppWebSocket();
