import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AppFetch } from "./AppFetch";

class FakeImage {
    static instances: FakeImage[] = [];

    src = "";
    crossOrigin = "";
    onload: (() => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;

    constructor() {
        FakeImage.instances.push(this);
    }
}

describe("AppFetch.pixels", () => {
    beforeEach(() => {
        FakeImage.instances = [];
        vi.stubGlobal("Image", FakeImage);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("does not cache-bust when bustCache is false, so it can be served from the <link preload>", () => {
        AppFetch.pixels(false).catch(() => {});

        const url = new URL(FakeImage.instances[0].src);
        expect(url.searchParams.has("t")).toBe(false);
        expect(url.pathname).toBe("/pixels.png");
    });

    it("cache-busts by default (reload/resync path)", () => {
        AppFetch.pixels().catch(() => {});

        const url = new URL(FakeImage.instances[0].src);
        expect(url.searchParams.has("t")).toBe(true);
    });
});

describe("AppFetch.rollbackUser", () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    function lastRequest() {
        const [url, init] = fetchMock.mock.lastCall as [URL, RequestInit];
        return { url, init, body: JSON.parse(init.body as string) };
    }

    beforeEach(() => {
        fetchMock = vi.fn(async () => ({
            status: 200,
            ok: true,
            text: async () => JSON.stringify({ pixels: 1312 }),
        }));
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("previews without applying, and sends credentials (the route is Moderator+)", async () => {
        const result = await AppFetch.rollbackUser({
            id: "42",
            hours: 3,
            apply: false,
        });

        const { url, init, body } = lastRequest();

        expect(url.pathname).toBe("/pixels/rollback");
        expect(init.method).toBe("POST");
        expect(init.credentials).toBe("include");
        expect(body).toEqual({ id: "42", hours: 3, apply: false });
        expect(result.pixels).toBe(1312);
    });

    it("passes apply through untouched, so a preview can never revert anything", async () => {
        await AppFetch.rollbackUser({ id: "42", hours: 24, apply: true });

        expect(lastRequest().body.apply).toBe(true);
    });

    it("rejects on an error response, so the caller can't treat a refusal as done", async () => {
        fetchMock.mockResolvedValueOnce({
            status: 403,
            ok: false,
            text: async () => JSON.stringify({ code: 0, message: "Forbidden" }),
        });

        await expect(
            AppFetch.rollbackUser({ id: "42", hours: 3, apply: true }),
        ).rejects.toBeTruthy();
    });
});

describe("AppFetch.userStats", () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn(async () => ({
            status: 200,
            ok: true,
            text: async () =>
                JSON.stringify({
                    user: {
                        id: "42",
                        username: null,
                        role: null,
                        avatar: null,
                    },
                    lifetime: {
                        placed: 0,
                        survived: 0,
                        seasons: 0,
                        achievements: [],
                    },
                    seasons: [],
                }),
        }));
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("sends credentials even though the route is public - a Moderator+ cookie is what makes behaviour.flags come back", async () => {
        await AppFetch.userStats("42");

        const [, init] = fetchMock.mock.lastCall as [URL, RequestInit];
        expect(init.credentials).toBe("include");
    });
});

describe("AppFetch's 401 refresh-and-retry", () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    function pathOf(call: unknown[]) {
        return (call[0] as URL).pathname;
    }

    beforeEach(() => {
        fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    /* A successful refresh doesn't guarantee the retried request succeeds -
     * an endpoint can keep 401ing for a reason that has nothing to do with
     * the token. `isRefreshing` was already reset to false by the time the
     * retry's own 401 came back, so it re-entered this branch and refreshed
     * again, forever - each pass a fresh pair of requests. */
    it("does not loop refresh+retry forever when the retried request still 401s", async () => {
        fetchMock.mockImplementation(async (url: URL) => {
            if (url.pathname === "/auth/refresh") {
                return { status: 200, ok: true, text: async () => "" };
            }

            return {
                status: 401,
                ok: false,
                text: async () =>
                    JSON.stringify({ code: 0, message: "Unauthorized" }),
            };
        });

        await expect(AppFetch.profile()).rejects.toBeTruthy();

        const targetCalls = fetchMock.mock.calls.filter(
            (call) => pathOf(call) === "/users/me",
        );
        // The original attempt plus exactly one retry after the refresh -
        // not an unbounded loop.
        expect(targetCalls).toHaveLength(2);
    });

    /* AppWebSocket's reconnect()/reauthorize() call AppFetch.refreshToken()
     * directly, in parallel with whatever REST call might independently hit
     * a 401 at the same moment - both used to fire their own /auth/refresh,
     * which loses a rotated cookie's second use if the backend rotates it. */
    it("dedupes concurrent refreshToken() calls into a single request", async () => {
        let refreshCalls = 0;
        fetchMock.mockImplementation(async (url: URL) => {
            if (url.pathname === "/auth/refresh") {
                refreshCalls++;
                return { status: 200, ok: true, text: async () => "" };
            }

            return { status: 200, ok: true, text: async () => "{}" };
        });

        await Promise.all([AppFetch.refreshToken(), AppFetch.refreshToken()]);

        expect(refreshCalls).toBe(1);
    });

    it("starts a fresh request for a refreshToken() call after the first has settled", async () => {
        let refreshCalls = 0;
        fetchMock.mockImplementation(async (url: URL) => {
            if (url.pathname === "/auth/refresh") {
                refreshCalls++;
                return { status: 200, ok: true, text: async () => "" };
            }

            return { status: 200, ok: true, text: async () => "{}" };
        });

        await AppFetch.refreshToken();
        await AppFetch.refreshToken();

        expect(refreshCalls).toBe(2);
    });
});

/**
 * The refresh route is rate-limited per IP, and an IP is a household - two
 * devices waking up together, or one iOS tab restoring while its socket
 * reconnects, spend the budget on nothing unusual. Every non-ok answer used
 * to clear the profile, so a 429 nobody saw read as being signed out.
 */
describe("AppFetch.refreshToken", () => {
    let fetchMock: ReturnType<typeof vi.fn>;
    let useProfileStore: (typeof import("@stores"))["useProfileStore"];

    beforeEach(async () => {
        ({ useProfileStore } = await import("@stores"));
        useProfileStore.setState({ user: { id: "42" } as never });

        fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("keeps the session when the refresh is rate-limited rather than refused", async () => {
        fetchMock.mockResolvedValue({
            status: 429,
            ok: false,
            text: async () => "",
        });

        await expect(AppFetch.refreshToken()).rejects.toBeTruthy();

        expect(useProfileStore.getState().user).not.toBeNull();
    });

    it("keeps the session when the gateway fails", async () => {
        fetchMock.mockResolvedValue({
            status: 502,
            ok: false,
            text: async () => "",
        });

        await expect(AppFetch.refreshToken()).rejects.toBeTruthy();

        expect(useProfileStore.getState().user).not.toBeNull();
    });

    it("clears the session when the refresh token is actually refused", async () => {
        fetchMock.mockResolvedValue({
            status: 401,
            ok: false,
            text: async () => "",
        });

        await expect(AppFetch.refreshToken()).rejects.toBeTruthy();

        expect(useProfileStore.getState().user).toBeNull();
    });

    /* The reconnect loop refreshes before every attempt, so an outage that
     * drops the socket repeatedly is what ran the per-IP budget out. */
    it("skips a reconnect's refresh when one succeeded a moment ago", async () => {
        let refreshCalls = 0;
        fetchMock.mockImplementation(async () => {
            refreshCalls++;
            return { status: 200, ok: true, text: async () => "" };
        });

        await AppFetch.refreshToken();
        expect(refreshCalls).toBe(1);

        await AppFetch.refreshTokenUnlessRecent(60_000);
        await AppFetch.refreshTokenUnlessRecent(60_000);

        expect(refreshCalls).toBe(1);

        // A window of zero is every caller that genuinely wants one now.
        await AppFetch.refreshTokenUnlessRecent(0);

        expect(refreshCalls).toBe(2);
    });
});
