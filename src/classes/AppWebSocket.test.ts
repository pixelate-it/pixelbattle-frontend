import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import {
    EnvelopeSchema,
    ServerMessageSchema,
    ErrorSchema,
    ErrorCode,
} from "@proto";
import { AppWebSocket } from "./AppWebSocket";
import { AppFetch } from "./AppFetch";
import { AppColor } from "./AppColor";
import { WebSocketStatus, WebSocketError } from "@interfaces";
import { ClientNotificationMap, ConnectionNotificationMap } from "@utils";
import { bus } from "@utils/events";
import { usePlaceStore, useProfileStore } from "@stores";
import type { ProfileInfo } from "@interfaces";
import { config } from "@config";
import { SocketCloseCode } from "@protocol";

vi.mock("@utils/pow", () => ({
    solvePoW: vi.fn(),
}));

import { solvePoW } from "@utils/pow";

class FakeWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    static instances: FakeWebSocket[] = [];

    readyState = FakeWebSocket.CONNECTING;
    binaryType = "";
    url: string;
    sent: unknown[] = [];

    onopen: (() => void) | null = null;
    onmessage: ((event: { data: unknown; target: unknown }) => void) | null =
        null;
    onclose:
        | ((event: { code: number; reason: string; target: unknown }) => void)
        | null = null;
    onerror: ((event: unknown) => void) | null = null;

    constructor(url: string | URL) {
        this.url = url.toString();
        FakeWebSocket.instances.push(this);
    }

    send(data: unknown) {
        this.sent.push(data);
    }

    close(code = 1000, reason = "") {
        if (this.readyState === FakeWebSocket.CLOSED) return;
        this.readyState = FakeWebSocket.CLOSED;
        // `target` and not just the payload: the client checks it to tell a
        // live connection's events from those of one it has already replaced.
        this.onclose?.({ code, reason, target: this });
    }

    // test helpers, not part of the real WebSocket API
    open() {
        this.readyState = FakeWebSocket.OPEN;
        this.onopen?.();
    }

    receive(data: unknown) {
        this.onmessage?.({ data, target: this });
    }
}

function latestSocket() {
    return FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
}

/* Wakes one instance the way returning to the tab does.
 *
 * Deliberately not `document.dispatchEvent`: every AppWebSocket ever built in
 * this file is still subscribed to the document (only `close()` unsubscribes),
 * so a dispatched event wakes all of them, and any socket they open lands in
 * the instance count the assertion is reading. */
function wakeTab(ws: AppWebSocket) {
    (ws as unknown as { onVisible: () => void }).onVisible();
}

/** Takes one already-created socket through the handshake. */
async function solve(socket: FakeWebSocket) {
    socket.open();

    vi.mocked(solvePoW).mockResolvedValueOnce("deadbeef");
    socket.receive(JSON.stringify({ challenge: "abc", difficulty: 4 }));
    // solvePoW resolution runs as a microtask.
    await Promise.resolve();
    await Promise.resolve();

    return socket;
}

async function connectAndSolve(ws: AppWebSocket) {
    ws.connect();

    return solve(latestSocket());
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function serverEnvelope(op: any, correlationId?: number) {
    return toBinary(
        EnvelopeSchema,
        create(EnvelopeSchema, {
            id: 1,
            timestamp: BigInt(0),
            correlationId,
            payload: {
                case: "server",
                value: create(ServerMessageSchema, { op }),
            },
        }),
    );
}

function decodeSentEnvelope(data: unknown) {
    return fromBinary(EnvelopeSchema, data as Uint8Array);
}

describe("AppWebSocket", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        FakeWebSocket.instances = [];
        vi.stubGlobal("WebSocket", FakeWebSocket);
        // vi.spyOn on an already-spied method reuses the existing spy rather
        // than resetting it, so its call count would otherwise leak across
        // tests - mockClear() first keeps each test's assertions isolated.
        vi.spyOn(AppFetch, "refreshToken")
            .mockClear()
            .mockResolvedValue(undefined);
        usePlaceStore.setState({ fetchImage: vi.fn() });
        vi.mocked(solvePoW).mockReset();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    /* The socket origin, not the API one. They are the same until a deployment
       sets VITE_SOCKET, which is exactly why this asserted the wrong one for a
       while without anybody noticing: the fallback made the two identical. */
    it("opens a socket at /socket derived from the configured socket origin", () => {
        const ws = new AppWebSocket();

        ws.connect();

        expect(latestSocket().url).toBe(
            new URL(
                "/socket",
                config.url.socket.origin.replace("http", "ws"),
            ).toString(),
        );
        expect(latestSocket().binaryType).toBe("arraybuffer");
    });

    it("emits CONNECTING status as soon as connect() is called", () => {
        const ws = new AppWebSocket();
        const statuses: WebSocketStatus[] = [];
        bus.on("socket:status", (s) => statuses.push(s));

        ws.connect();

        expect(statuses).toEqual([WebSocketStatus.CONNECTING]);
    });

    it("solves the PoW challenge and replies with the nonce", async () => {
        const ws = new AppWebSocket();
        vi.mocked(solvePoW).mockResolvedValueOnce("deadbeef");

        ws.connect();
        const socket = latestSocket();
        socket.open();
        socket.receive(JSON.stringify({ challenge: "abc", difficulty: 4 }));
        await Promise.resolve();
        await Promise.resolve();

        expect(solvePoW).toHaveBeenCalledWith(
            "abc",
            4,
            expect.any(AbortSignal),
        );
        expect(socket.sent).toContainEqual(
            JSON.stringify({ nonce: "deadbeef" }),
        );
    });

    it("closes with 4008 if the PoW challenge can't be solved", async () => {
        const ws = new AppWebSocket();
        vi.mocked(solvePoW).mockRejectedValueOnce(new Error("bad challenge"));

        ws.connect();
        const socket = latestSocket();
        socket.open();
        socket.receive(JSON.stringify({ challenge: "abc", difficulty: 4 }));
        await Promise.resolve();
        await Promise.resolve();

        expect(socket.readyState).toBe(FakeWebSocket.CLOSED);
    });

    it("emits ACTIVE once the native socket opens", async () => {
        const ws = new AppWebSocket();
        const statuses: WebSocketStatus[] = [];
        bus.on("socket:status", (s) => statuses.push(s));

        await connectAndSolve(ws);

        expect(statuses).toContain(WebSocketStatus.ACTIVE);
    });

    /* The snapshot is synced against the subscription, not the open: one taken
     * before the handshake predates it, and what was published in between was
     * in neither it nor the stream. */
    it("announces the subscription once, on the first state after solving", async () => {
        const ws = new AppWebSocket();
        const subscribed: { serverNow: number }[] = [];
        bus.on("socket:subscribed", (s) => subscribed.push(s));

        const socket = await connectAndSolve(ws);
        expect(subscribed).toHaveLength(0);

        const state = serverEnvelope({ case: "state", value: { online: 1 } });
        socket.receive(state);
        socket.receive(state);

        expect(subscribed).toHaveLength(1);
        expect(typeof subscribed[0]!.serverNow).toBe("number");
    });

    it("reconnects on TRY_AGAIN, which is not a strike", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);
        const first = latestSocket();

        first.close(SocketCloseCode.TRY_AGAIN);
        await vi.advanceTimersByTimeAsync(config.ws.reconnectMaxDelay);

        expect(latestSocket()).not.toBe(first);
    });

    it("leaves a PoW that ran out of time to the server's TRY_AGAIN", async () => {
        const ws = new AppWebSocket();
        vi.mocked(solvePoW).mockRejectedValueOnce(
            new Error("pow: gave up before the server's handshake window"),
        );

        ws.connect();
        const socket = latestSocket();
        socket.open();
        socket.receive(JSON.stringify({ challenge: "abc", difficulty: 5 }));
        await Promise.resolve();
        await Promise.resolve();

        // Not CLIENT_POW_FAILED, which this client would never retry.
        expect(socket.readyState).not.toBe(FakeWebSocket.CLOSED);
    });

    it("decodes server 'state' messages onto the bus", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const states: unknown[] = [];
        bus.on("socket:state", (s) => states.push(s));

        socket.receive(
            serverEnvelope({
                case: "state",
                value: {
                    name: "round-1",
                    cooldown: 5,
                    ended: false,
                    online: 42,
                },
            }),
        );

        expect(states).toHaveLength(1);
        expect(states[0]).toMatchObject({
            name: "round-1",
            cooldown: 5,
            ended: false,
            online: 42,
        });
    });

    it("decodes server 'pixel' messages onto the bus", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const pixels: unknown[] = [];
        bus.on("socket:pixel", (p) => pixels.push(p));

        socket.receive(
            serverEnvelope({
                case: "pixel",
                value: { x: 7, y: 2, color: 0xff0000 },
            }),
        );

        expect(pixels).toEqual([{ x: 7, y: 2, color: 0xff0000 }]);
    });

    it("decodes server 'fill' messages onto the bus", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const fills: unknown[] = [];
        bus.on("socket:fill", (f) => fills.push(f));

        socket.receive(
            serverEnvelope({
                case: "fill",
                value: {
                    startX: 1,
                    startY: 2,
                    endX: 10,
                    endY: 20,
                    color: 0x00ff00,
                },
            }),
        );

        expect(fills).toEqual([
            { startX: 1, startY: 2, endX: 10, endY: 20, color: 0x00ff00 },
        ]);
    });

    it("decodes server 'batch' messages onto the bus", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const batches: unknown[] = [];
        bus.on("socket:batch", (b) => batches.push(b));

        socket.receive(
            serverEnvelope({
                case: "batch",
                value: {
                    pixels: [
                        { x: 3, y: 0, color: 0x112233 },
                        /* Negative, which is where a season expanded left or
                         * up keeps a good part of its artwork - and a sint32
                         * on the wire, so it has to survive the round trip
                         * rather than decode as four billion. */
                        { x: -9, y: -1, color: 0xffffff },
                    ],
                },
            }),
        );

        /* One event carrying every pixel, not one per pixel - the painter
         * relies on that to coalesce a rollback into a single repaint. */
        expect(batches).toEqual([
            {
                pixels: [
                    { x: 3, y: 0, color: 0x112233 },
                    { x: -9, y: -1, color: 0xffffff },
                ],
            },
        ]);
    });

    it("emits ui:notify for a known error code", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const notifications: unknown[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        socket.receive(
            toBinary(
                EnvelopeSchema,
                create(EnvelopeSchema, {
                    id: 1,
                    timestamp: BigInt(0),
                    payload: {
                        case: "error",
                        value: create(ErrorSchema, {
                            code: ErrorCode.USER_COOLDOWN,
                        }),
                    },
                }),
            ),
        );

        expect(notifications).toHaveLength(1);
    });

    /* A connection's identity is fixed at the upgrade, so a socket that opened
     * with an expired cookie refuses every placement for the rest of its life -
     * however fresh the cookie becomes afterwards. Only a new connection picks
     * the session back up. */
    describe("unauthenticated refusal under a signed-in page", () => {
        const sendUnauthenticated = (socket: FakeWebSocket) =>
            socket.receive(
                toBinary(
                    EnvelopeSchema,
                    create(EnvelopeSchema, {
                        id: 1,
                        timestamp: BigInt(0),
                        payload: {
                            case: "error",
                            value: create(ErrorSchema, {
                                code: ErrorCode.USER_NOT_FOUND,
                            }),
                        },
                    }),
                ),
            );

        it("refreshes the token and reconnects, saying nothing", async () => {
            useProfileStore.setState({
                user: {} as unknown as ProfileInfo,
            });

            const ws = new AppWebSocket();
            const socket = await connectAndSolve(ws);
            const notifications: unknown[] = [];
            bus.on("ui:notify", (n) => notifications.push(n));

            sendUnauthenticated(socket);
            await vi.runOnlyPendingTimersAsync();

            expect(AppFetch.refreshToken).toHaveBeenCalled();
            expect(FakeWebSocket.instances.length).toBeGreaterThan(1);
            // Telling a player who is demonstrably signed in that they are not
            // is worse than saying nothing while it is being fixed.
            expect(notifications).toEqual([]);
        });

        it("says so instead when the session is genuinely gone", async () => {
            useProfileStore.setState({
                user: {} as unknown as ProfileInfo,
            });
            vi.mocked(AppFetch.refreshToken).mockImplementationOnce(() => {
                // What the real one does on a 401, and only on a 401.
                useProfileStore.setState({ user: null });

                return Promise.reject(new Error("Session expired"));
            });

            const ws = new AppWebSocket();
            const socket = await connectAndSolve(ws);
            const notifications: { title?: string }[] = [];
            bus.on("ui:notify", (n) => notifications.push(n));

            sendUnauthenticated(socket);
            await vi.runOnlyPendingTimersAsync();

            expect(notifications).toEqual([
                {
                    ...ConnectionNotificationMap[ErrorCode.USER_NOT_FOUND],
                    type: "error",
                },
            ]);
            expect(FakeWebSocket.instances).toHaveLength(1);
        });

        /* A refresh can fail without saying anything about the session: the
         * route is rate-limited per IP, which is per household, and the
         * tunnel in front of it has its own bad days. Telling a player who is
         * still signed in that they are not is how a blip they never saw read
         * as being logged out. */
        it("stays quiet when the refresh failed for a reason that is not the session", async () => {
            useProfileStore.setState({
                user: {} as unknown as ProfileInfo,
            });
            vi.mocked(AppFetch.refreshToken).mockRejectedValueOnce(
                new Error("Refresh failed: 429"),
            );

            const ws = new AppWebSocket();
            const socket = await connectAndSolve(ws);
            const notifications: { title?: string }[] = [];
            bus.on("ui:notify", (n) => notifications.push(n));

            sendUnauthenticated(socket);
            await vi.runOnlyPendingTimersAsync();

            expect(notifications).toEqual([]);
            expect(useProfileStore.getState().user).not.toBeNull();
        });

        it("leaves a signed-out visitor with the plain notice", async () => {
            useProfileStore.setState({ user: null });

            const ws = new AppWebSocket();
            const socket = await connectAndSolve(ws);
            const notifications: unknown[] = [];
            bus.on("ui:notify", (n) => notifications.push(n));

            sendUnauthenticated(socket);
            await vi.runOnlyPendingTimersAsync();

            // Nothing to refresh, and the notice is simply true.
            expect(AppFetch.refreshToken).not.toHaveBeenCalled();
            expect(notifications).toHaveLength(1);
        });

        /* One attempt per connection is not a bound on its own: if the refresh
         * keeps succeeding and the new socket keeps coming up unauthenticated,
         * every click would buy another reconnect. */
        it("does not retry again inside the cooldown", async () => {
            useProfileStore.setState({
                user: {} as unknown as ProfileInfo,
            });

            const ws = new AppWebSocket();
            sendUnauthenticated(await connectAndSolve(ws));
            await vi.runOnlyPendingTimersAsync();

            const notifications: unknown[] = [];
            bus.on("ui:notify", (n) => notifications.push(n));

            // The reconnected socket comes up and is refused the same way.
            await solve(latestSocket());
            const before = FakeWebSocket.instances.length;

            sendUnauthenticated(latestSocket());
            await vi.runOnlyPendingTimersAsync();

            expect(FakeWebSocket.instances).toHaveLength(before);
            expect(notifications).toHaveLength(1);
        });
    });

    /* The server answers a handler that failed outright with UNSPECIFIED, and a
     * newer one may send a code this build has never heard of. Both revert the
     * pixel on screen, so saying nothing reads as the click not registering. */
    it("falls back to generic copy for a code it has no entry for", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const notifications: { title?: string }[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        socket.receive(
            toBinary(
                EnvelopeSchema,
                create(EnvelopeSchema, {
                    id: 1,
                    timestamp: BigInt(0),
                    payload: {
                        case: "error",
                        // Cast because that is the point: a code no
                        // generated enum in this build knows about.
                        value: create(ErrorSchema, {
                            code: 999 as ErrorCode,
                        }),
                    },
                }),
            ),
        );

        expect(notifications).toEqual([
            {
                ...ConnectionNotificationMap[ErrorCode.UNSPECIFIED],
                type: "error",
            },
        ]);
    });

    it("reports NoConnection-equivalent state via `closed` once CLOSED", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);

        expect(ws.closed).toBe(false);

        socket.close(SocketCloseCode.DUPLICATE_SESSION);

        expect(ws.closed).toBe(true);
    });

    it("does not reconnect when another tab takes the session over", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const errors: (WebSocketError | null)[] = [];
        bus.on("socket:error", (e) => errors.push(e));

        socket.close(SocketCloseCode.DUPLICATE_SESSION);
        await vi.runOnlyPendingTimersAsync();

        expect(errors).toEqual([WebSocketError.DUPLICATE]);
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    /* 1000 and 1001 are what an edge or a restarting server close with; a
     * duplicate session has a code of its own now, so neither may strand
     * the tab. */
    it.each([1000, 1001])("reconnects on a plain %i close", async (code) => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);

        socket.close(code);
        await vi.advanceTimersByTimeAsync(config.ws.reconnectMaxDelay);

        expect(latestSocket()).not.toBe(socket);
    });

    it("raises a notice that does not expire when another tab takes the session over", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const notifications: { duration?: number }[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        socket.close(SocketCloseCode.DUPLICATE_SESSION);
        await vi.runOnlyPendingTimersAsync();

        // This tab never reconnects, so a notice that faded out would leave
        // nothing on screen to explain why the canvas stopped responding.
        expect(notifications).toHaveLength(1);
        expect(notifications[0]).toMatchObject({
            ...ClientNotificationMap.DuplicateSession,
            type: "error",
            duration: 0,
        });
    });

    it("reconnects (without surfacing a connection error) on a session-rotation (1012) close", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const errors: (WebSocketError | null)[] = [];
        bus.on("socket:error", (e) => errors.push(e));

        socket.close(SocketCloseCode.SERVICE_RESTART);

        expect(errors).toEqual([WebSocketError.NORMALLY]);
        expect(FakeWebSocket.instances).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(config.ws.reconnect);
        expect(FakeWebSocket.instances).toHaveLength(2);
    });

    it("surfaces a rate-limit notice and does not reconnect on a lockout (1013) close", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const errors: (WebSocketError | null)[] = [];
        const notifications: unknown[] = [];
        bus.on("socket:error", (e) => errors.push(e));
        bus.on("ui:notify", (n) => notifications.push(n));

        socket.close(SocketCloseCode.LOCKED_OUT);
        await vi.runOnlyPendingTimersAsync();

        expect(errors).toEqual([WebSocketError.RATELIMITED]);
        expect(notifications).toHaveLength(1);
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it("comes back on its own once the lockout it was told about expires", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);
        const notifications: {
            message?: string;
            vars?: Record<string, unknown>;
        }[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        // The backend puts the lockout's remaining time in the close reason.
        socket.close(SocketCloseCode.LOCKED_OUT, "5000");

        expect(notifications).toHaveLength(1);
        expect(notifications[0].message).toBe(
            "notifications.the_connection_will_come_back_in_duration",
        );
        /* The key, not "5 sec": a lockout lands mid-reconnect-storm, which is
         * exactly when the catalog may still be loading, so the value is left
         * for the card to translate along with the sentence it sits in. */
        expect(notifications[0].vars?.duration).toEqual({
            key: "notifications.count_sec",
            vars: { count: 5 },
        });

        // Still down while it is being served - and a tab switch in the middle
        // must not spend an attempt (or a second toast) on a socket the server
        // is going to refuse anyway.
        await vi.advanceTimersByTimeAsync(4000);
        wakeTab(ws);
        await vi.advanceTimersByTimeAsync(0);
        expect(FakeWebSocket.instances).toHaveLength(1);
        expect(notifications).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(2000);
        expect(FakeWebSocket.instances).toHaveLength(2);
    });

    it.each([1003, 1007])(
        "does not retry a strike-costing rejection (%i) when the tab comes back",
        async (code) => {
            const ws = new AppWebSocket();
            await connectAndSolve(ws);

            latestSocket().close(code);
            await vi.advanceTimersByTimeAsync(config.ws.reconnectMaxDelay);

            /* The condition behind these closes belongs to what this client
             * sends, so returning to the tab reproduces it exactly - and each
             * reproduction is another strike towards locking the whole address
             * out. Alt-tabbing was how three of them got collected without the
             * player doing anything at all. */
            wakeTab(ws);
            await vi.advanceTimersByTimeAsync(0);

            expect(FakeWebSocket.instances).toHaveLength(1);
        },
    );

    it.each([1003, 1007, 1008])(
        "does not reconnect into a server-side protocol rejection (%i)",
        async (code) => {
            const ws = new AppWebSocket();
            const socket = await connectAndSolve(ws);
            const errors: (WebSocketError | null)[] = [];
            bus.on("socket:error", (e) => errors.push(e));

            socket.close(code);
            await vi.runOnlyPendingTimersAsync();

            // Each of these closes costs the IP a strike on the backend, so a
            // retry loop here is what turns one bad frame into an anti-bot
            // lockout for every tab sharing the address.
            expect(errors).toEqual([WebSocketError.PROTOCOL]);
            expect(FakeWebSocket.instances).toHaveLength(1);
        },
    );

    it("reconnects with exponential backoff after a 4000 close", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);

        latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
        expect(FakeWebSocket.instances).toHaveLength(1);

        // first attempt: base delay (config.ws.reconnect)
        await vi.advanceTimersByTimeAsync(config.ws.reconnect - 1);
        expect(FakeWebSocket.instances).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(FakeWebSocket.instances).toHaveLength(2);
        expect(AppFetch.refreshToken).toHaveBeenCalledTimes(1);

        // second attempt: doubled delay
        latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
        await vi.advanceTimersByTimeAsync(config.ws.reconnect * 2 - 1);
        expect(FakeWebSocket.instances).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(1);
        expect(FakeWebSocket.instances).toHaveLength(3);
    });

    it("caps reconnect delay at reconnectMaxDelay", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);

        // Drive enough 4000-closes to blow past the point where doubling
        // would exceed reconnectMaxDelay.
        let attempt = 0;
        while (
            config.ws.reconnect * 2 ** attempt <
            config.ws.reconnectMaxDelay
        ) {
            attempt++;
        }

        for (let i = 0; i < attempt; i++) {
            latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
            await vi.runOnlyPendingTimersAsync();
        }

        const countBefore = FakeWebSocket.instances.length;
        latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
        await vi.advanceTimersByTimeAsync(config.ws.reconnectMaxDelay - 1);
        expect(FakeWebSocket.instances).toHaveLength(countBefore);
        await vi.advanceTimersByTimeAsync(1);
        expect(FakeWebSocket.instances).toHaveLength(countBefore + 1);
    });

    it("keeps retrying at the capped delay past reconnectAttempts", async () => {
        const ws = new AppWebSocket();
        const notices: string[] = [];
        bus.on("ui:notify", (notification) => notices.push(notification.title));

        await connectAndSolve(ws);

        for (let i = 0; i < config.ws.reconnectAttempts; i++) {
            latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
            await vi.runOnlyPendingTimersAsync();
        }

        // Giving up here left the tab holding a dead socket with no way back
        // short of a reload - and the outage this guards against is exactly
        // when reloading is no help either. Only the pace stays bounded.
        const countBefore = FakeWebSocket.instances.length;
        latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
        await vi.advanceTimersByTimeAsync(config.ws.reconnectMaxDelay - 1);
        expect(FakeWebSocket.instances).toHaveLength(countBefore);
        await vi.advanceTimersByTimeAsync(1);
        expect(FakeWebSocket.instances).toHaveLength(countBefore + 1);

        // ...but the player is told once, rather than left watching a canvas
        // that has quietly stopped updating.
        expect(notices).toEqual([ClientNotificationMap.NoConnection.title]);
    });

    it("retries on returning to the tab after a close it won't retry on its own", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);

        /* A lockout that did not say how long it has left is one the loop
         * cannot time a retry to, so it leaves it to the wake-ups - which is
         * how a backgrounded tab comes back to a socket that is dead for a
         * reason no longer true. (1008 and then 1001 used to be the example;
         * the first now means only a breach, and the second is retried by
         * the loop itself.) */
        latestSocket().close(SocketCloseCode.LOCKED_OUT);
        await vi.advanceTimersByTimeAsync(config.ws.reconnectMaxDelay);

        const before = FakeWebSocket.instances.length;

        document.dispatchEvent(new Event("visibilitychange"));
        await vi.advanceTimersByTimeAsync(0);

        expect(FakeWebSocket.instances.length).toBeGreaterThan(before);
    });

    it("closes a connection whose pongs stop arriving", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);

        // The deadline armed by the first ping has to survive the next tick of
        // the ping loop - both are 5s, so a deadline rearmed on every ping is
        // one that never gets to fire, and a silently dead socket would never
        // be noticed at all.
        await vi.advanceTimersByTimeAsync(5000);

        expect(socket.readyState).toBe(FakeWebSocket.CLOSED);
    });

    it("does not let a dead connection's ping deadline close its replacement", async () => {
        const ws = new AppWebSocket();
        const first = await connectAndSolve(ws);

        // Solving fires a ping straight away, so a pong deadline is armed and
        // pending on `first` at the moment it dies.
        first.close(1006);

        await vi.advanceTimersByTimeAsync(config.ws.reconnect);

        const second = latestSocket();
        expect(second).not.toBe(first);

        second.open();
        vi.mocked(solvePoW).mockResolvedValueOnce("deadbeef");
        second.receive(JSON.stringify({ challenge: "abc", difficulty: 4 }));
        await Promise.resolve();
        await Promise.resolve();

        // Past where the first socket's deadline would have fired, and short
        // of the second's own. Left armed, it closed whichever socket the
        // client had moved on to - so every reconnect died a few seconds in.
        await vi.advanceTimersByTimeAsync(4000);

        expect(second.readyState).toBe(FakeWebSocket.OPEN);
    });

    it("only sends pixels once the socket is open and the PoW challenge is solved", async () => {
        const ws = new AppWebSocket();
        ws.connect();
        const socket = latestSocket();

        // Rejected, not resolved: the caller undoes its optimistic draw and
        // cooldown on a rejection, and nothing was sent to keep them for.
        await expect(
            ws.putPixel({ x: 5, y: 1 }, new AppColor("#ff0000")),
        ).rejects.toBeInstanceOf(Error);
        expect(socket.sent).toHaveLength(0);
        expect(ws.ready).toBe(false);

        socket.open();
        await expect(
            ws.putPixel({ x: 5, y: 1 }, new AppColor("#ff0000")),
        ).rejects.toBeInstanceOf(Error);
        expect(socket.sent).toHaveLength(0); // open but PoW not solved yet
        expect(ws.closed).toBe(false);
        expect(ws.ready).toBe(false);

        vi.mocked(solvePoW).mockResolvedValueOnce("deadbeef");
        socket.receive(JSON.stringify({ challenge: "abc", difficulty: 4 }));
        await Promise.resolve();
        await Promise.resolve();

        // Solving also fires an immediate ping (startPingInterval's first
        // call), so compare against the count right before this putPixel
        // rather than an absolute number.
        const sentBeforePixel = socket.sent.length;
        const pixelPromise = ws.putPixel(
            { x: 5, y: 1 },
            new AppColor("#ff0000"),
        );
        expect(socket.sent).toHaveLength(sentBeforePixel + 1);

        const sentId = decodeSentEnvelope(
            socket.sent[socket.sent.length - 1],
        ).id;
        socket.receive(
            serverEnvelope(
                { case: "pixel", value: { x: 5, y: 1, color: 0xff0000 } },
                sentId,
            ),
        );

        await expect(pixelPromise).resolves.toBeUndefined();
    });

    it("rejects the putPixel promise when the server responds with an error for it", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);

        const pixelPromise = ws.putPixel(
            { x: 5, y: 1 },
            new AppColor("#ff0000"),
        );
        const sentId = decodeSentEnvelope(
            socket.sent[socket.sent.length - 1],
        ).id;

        socket.receive(
            toBinary(
                EnvelopeSchema,
                create(EnvelopeSchema, {
                    id: 1,
                    timestamp: BigInt(0),
                    correlationId: sentId,
                    payload: {
                        case: "error",
                        value: create(ErrorSchema, {
                            code: ErrorCode.USER_COOLDOWN,
                        }),
                    },
                }),
            ),
        );

        await expect(pixelPromise).rejects.toBeTruthy();
    });

    it("rejects pending putPixel promises when the connection closes before an ack arrives", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);

        const pixelPromise = ws.putPixel(
            { x: 5, y: 1 },
            new AppColor("#ff0000"),
        );
        socket.close(SocketCloseCode.DUPLICATE_SESSION);

        await expect(pixelPromise).rejects.toBeTruthy();
    });

    it("closes (and reconnects) the connection when a pixel ack never arrives, instead of leaving a stalled request open", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);

        const pixelPromise = ws.putPixel(
            { x: 5, y: 1 },
            new AppColor("#ff0000"),
        );
        // Swallow the rejection assertion below settles it - this just
        // stops the test runner from also flagging an unhandled rejection
        // while the timer is still pending.
        pixelPromise.catch(() => {});

        expect(socket.readyState).toBe(FakeWebSocket.OPEN);

        await vi.advanceTimersByTimeAsync(config.ws.ackTimeout);

        await expect(pixelPromise).rejects.toBeTruthy();
        expect(socket.readyState).toBe(FakeWebSocket.CLOSED);

        // A stalled ack is treated the same as a dead connection (like the
        // ping/pong timeout), so it should reconnect rather than just hang.
        const countBefore = FakeWebSocket.instances.length;
        await vi.advanceTimersByTimeAsync(config.ws.reconnect);
        expect(FakeWebSocket.instances).toHaveLength(countBefore + 1);
    });

    it("close() tears down timers and closes the socket without triggering reconnect", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);
        const socket = latestSocket();

        ws.close();

        expect(socket.readyState).toBe(FakeWebSocket.CLOSED);
        await vi.runOnlyPendingTimersAsync();
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    /* A retry's setTimeout callback clears `this.retry` as its own first
     * line, so close() landing while the callback is mid-await (racing
     * AppFetch.refreshToken against refreshTimeout) finds nothing left to
     * cancel and used to connect() anyway - right after being told to shut
     * down, and with none of the wake/online listeners close() had just
     * removed. */
    it("does not open a connection from a retry that close() raced mid-refresh", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);

        let releaseRefresh: () => void = () => {};
        vi.mocked(AppFetch.refreshToken).mockReturnValueOnce(
            new Promise((resolve) => (releaseRefresh = resolve)),
        );

        latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
        await vi.advanceTimersByTimeAsync(config.ws.reconnect);

        // The retry's timer has fired and is now awaiting the refresh race.
        const countBefore = FakeWebSocket.instances.length;

        ws.close();
        releaseRefresh();
        await vi.runOnlyPendingTimersAsync();

        expect(FakeWebSocket.instances).toHaveLength(countBefore);
    });

    /* The same window, from the other side: `this.retry` is null for the whole
     * of the refresh race, so both the wake-up's own "already scheduled" check
     * and reconnect()'s used to read it as nothing being in flight and arm a
     * second attempt behind the first. Two callbacks then came out of the one
     * refresh and called connect() one after the other, and the first socket -
     * no longer `this.connection`, never closed, since a WebSocket does not
     * close because a reference was dropped - stayed open alongside it for the
     * backend to pick between. */
    it("does not open a second connection when the tab wakes mid-refresh", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);

        let releaseRefresh: () => void = () => {};
        vi.mocked(AppFetch.refreshToken).mockReturnValueOnce(
            new Promise((resolve) => (releaseRefresh = resolve)),
        );

        latestSocket().close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
        await vi.advanceTimersByTimeAsync(config.ws.reconnect);

        // The retry's timer has fired and is now awaiting the refresh race.
        wakeTab(ws);
        await vi.advanceTimersByTimeAsync(0);

        releaseRefresh();
        await vi.runOnlyPendingTimersAsync();

        // The one the retry opened, and no second one behind it.
        expect(FakeWebSocket.instances).toHaveLength(2);
    });

    /* connect() clears the flag close() sets, so a fresh bootstrap() after a
     * cleanup() (the HMR/StrictMode-remount guard) still opens a socket. */
    it("connects normally again after close(), rather than staying destroyed forever", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);
        ws.close();

        ws.connect();

        expect(FakeWebSocket.instances).toHaveLength(2);
        expect(latestSocket().readyState).not.toBe(FakeWebSocket.CLOSED);
    });

    it("still wakes up after a close() and connect() on the same instance", async () => {
        const ws = new AppWebSocket();
        await connectAndSolve(ws);
        ws.close();

        /* close() takes the wake-up listeners down; this is bootstrap's
         * cleanup on a remount followed by bootstrap again. A dispatched event
         * rather than wakeTab(), since the listener being attached at all is
         * what is under test. */
        await connectAndSolve(ws);
        latestSocket().close(SocketCloseCode.LOCKED_OUT);
        await vi.advanceTimersByTimeAsync(config.ws.reconnectMaxDelay);

        /* Read off this instance: every other one built in this file is
         * still subscribed too, so a growing instance count proves nothing. */
        const connection = () =>
            (ws as unknown as { connection: unknown }).connection;
        const before = connection();

        document.dispatchEvent(new Event("visibilitychange"));
        await vi.advanceTimersByTimeAsync(0);

        expect(connection()).not.toBe(before);
    });

    /* `connection` is only assigned inside connect(), and `<Place>` mounts
     * from its own effect racing bootstrap() - a tap on the canvas before
     * connect() has ever run reached this getter with nothing to read. */
    it("reports closed rather than throwing before connect() has ever run", () => {
        const ws = new AppWebSocket();

        expect(ws.closed).toBe(true);
    });

    describe("PoW handshake racing a reconnect", () => {
        it("does not hand the nonce to a socket that replaced the one solving it", async () => {
            const ws = new AppWebSocket();
            ws.connect();
            const first = latestSocket();
            first.open();

            let resolveSolve: (nonce: string) => void = () => {};
            vi.mocked(solvePoW).mockReturnValueOnce(
                new Promise((resolve) => (resolveSolve = resolve)),
            );
            first.receive(JSON.stringify({ challenge: "abc", difficulty: 4 }));

            // The connection drops and reconnects while solving is still in
            // flight.
            first.close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
            await vi.advanceTimersByTimeAsync(config.ws.reconnect);
            const second = latestSocket();
            expect(second).not.toBe(first);

            resolveSolve("deadbeef");
            await vi.advanceTimersByTimeAsync(0);

            // Solving finished after the swap - its nonce must not have gone
            // to `second`, whose own handshake this did not solve.
            expect(second.sent).toHaveLength(0);
        });

        it("does not close a socket that replaced the one whose PoW solve failed", async () => {
            const ws = new AppWebSocket();
            ws.connect();
            const first = latestSocket();
            first.open();

            let failSolve: (err: Error) => void = () => {};
            vi.mocked(solvePoW).mockReturnValueOnce(
                new Promise((_resolve, reject) => (failSolve = reject)),
            );
            first.receive(JSON.stringify({ challenge: "abc", difficulty: 4 }));

            first.close(SocketCloseCode.CLIENT_ACK_TIMEOUT);
            await vi.advanceTimersByTimeAsync(config.ws.reconnect);
            const second = latestSocket();

            failSolve(new Error("bad challenge"));
            await vi.advanceTimersByTimeAsync(0);

            // The failure belonged to `first`'s challenge, not to `second` -
            // closing it with CLIENT_POW_FAILED would have killed a healthy
            // connection for an error that was never its own, permanently
            // (this client never retries that code).
            expect(second.readyState).not.toBe(FakeWebSocket.CLOSED);
        });
    });

    /* onmessage is never awaited by the WebSocket API, so a decode failure
     * inside it (a corrupted frame, a schema this build has never heard of)
     * has to be caught here or nothing else ever catches it. */
    it("does not let a malformed frame become an unhandled rejection", async () => {
        const ws = new AppWebSocket();
        const socket = await connectAndSolve(ws);

        expect(() =>
            socket.receive(new Uint8Array([0xff, 0x00, 0xff])),
        ).not.toThrow();

        // The socket itself is unaffected - still open, ready for the next
        // (well-formed) frame.
        expect(socket.readyState).toBe(FakeWebSocket.OPEN);
    });
});
