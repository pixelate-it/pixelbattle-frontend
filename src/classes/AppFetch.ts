import type {
    Ban,
    CanvasExpansion,
    ErrorResponse,
    FeaturesResponse,
    FillArea,
    FlaggedSeason,
    GameDraft,
    GameEdit,
    GameInfo,
    ModeManifest,
    ModeStopBehaviour,
    PixelInfo,
    ProfileInfo,
    ProfilePatch,
    ProfileSearch,
    RollbackResult,
    ScheduledGame,
    Tag,
    TagDraft,
    TagEdit,
    TagLeaderboard,
    TagMember,
    TagRequest,
    TerritoryMap,
    UserRole,
    UserStats,
} from "@interfaces";
import { ServerNotificationDetailsMap, ServerNotificationMap } from "@utils";
import { config } from "@config";

declare global {
    interface Window {
        AppFetch: typeof AppFetch;
    }
}

/** How long an image fetched over `fetch()` may take - see `fetchImage`. */
const IMAGE_TIMEOUT_MS = 15_000;

/** How long `features()` may take before the answer is "unknown". */
const FEATURES_TIMEOUT_MS = 5_000;

/** How long `territories()` may take; the next poll or update tries again. */
const TERRITORIES_TIMEOUT_MS = 10_000;

/** A past moment of the canvas, and where on the plane its top-left is. */
export interface HistoryFrame {
    image: HTMLImageElement;
    corner: { x: number; y: number } | null;
}

export class AppFetch {
    private static isRefreshing = false;
    private static refreshSubscribers: ((error?: Error) => void)[] = [];

    public static pixels(bustCache = true) {
        return new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            const url = new URL("/pixels.png", config.url.api);

            if (bustCache) {
                // Bypass the cache on reloads/resyncs: browsers/ISPs can
                // serve a stale snapshot of the canvas, making freshly
                // placed pixels look like they "reverted". Skipped only for
                // the very first load (see usePlaceStore.fetchImage) so it
                // can be served from index.html's <link rel="preload"> for
                // this exact URL (vite/preload.ts) instead of the browser
                // discarding those bytes and re-downloading the same image.
                url.searchParams.append("t", Date.now().toString());
            }

            img.src = url.href;
            img.crossOrigin = "anonymous";
            img.onload = () => resolve(img);
            img.onerror = (e) => reject(e);
        });
    }

    /**
     * The canvas as it looked at `at` (epoch ms).
     *
     * Goes through `fetch()` rather than `image()`'s bare `<img>` - unlike
     * `pixels()`/`heatmap()`, this endpoint can answer a structured error
     * (`ReplaySessionInvalidatedError`, when a moderator's rollback compacts
     * the recording out from under an in-flight scrubber cursor - see the
     * backend's `replay.ts`) that the caller needs to tell apart from an
     * ordinary failure, and an `<img>`'s `onerror` carries no status code or
     * body at all. The result is still an `HTMLImageElement` the renderer can
     * draw directly, built from a blob URL - which, being same-origin by
     * construction, never taints the canvas the way a cross-origin `<img>`
     * would without the server's CORS headers cooperating.
     */
    public static async history(at: number): Promise<HistoryFrame> {
        const url = new URL(
            `/pixels/history.png?at=${Math.floor(at)}`,
            config.url.api,
        );

        const { image, headers } = await AppFetch.fetchImage(url);

        /* The frame's own corner. A past moment's window is not the live
         * one - an expansion anchored left or up, or a season whose canvas
         * moves, puts it elsewhere - and the PNG says how big it was but not
         * where. Null from a backend that predates the header. */
        const minX = headers.get("X-Canvas-Min-X");
        const minY = headers.get("X-Canvas-Min-Y");

        return {
            image,
            corner:
                minX !== null && minY !== null
                    ? { x: Number(minX), y: Number(minY) }
                    : null,
        };
    }

    /**
     * The live canvas, with the moment it is known to be complete up to.
     *
     * `pixels()` is an `<img>`, which cannot read a header, and a resync needs
     * one: the socket replays everything published after it subscribed, so a
     * snapshot rendered before that moment loses whatever was published in
     * between - in neither the image nor the stream. `currentAt` (server
     * clock) is what tells the two apart; null from a backend without it.
     */
    public static async snapshot(): Promise<{
        image: HTMLImageElement;
        currentAt: number | null;
    }> {
        const url = new URL("/pixels.png", config.url.api);
        url.searchParams.append("t", Date.now().toString());

        const { image, headers } = await AppFetch.fetchImage(url);
        const currentAt = headers.get("X-Image-Current-At");

        return {
            image,
            currentAt: currentAt === null ? null : Number(currentAt),
        };
    }

    /**
     * An image over `fetch()`, for the endpoints whose headers or structured
     * errors matter - see `history()`.
     */
    private static async fetchImage(
        url: URL,
    ): Promise<{ image: HTMLImageElement; headers: Headers }> {
        /* Bounded: a resync holds every live pixel back until its snapshot
         * lands, so a request that never answers would hold them without end. */
        const response = await fetch(url, {
            signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
        });

        if (!response.ok) {
            const text = await response.text();
            let error: ErrorResponse;

            try {
                error = JSON.parse(text);
            } catch {
                error = {
                    statusCode: response.status,
                    code: "Unknown",
                    message: "notifications.try_reloading_the_page",
                };
            }

            throw error;
        }

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);

        return new Promise((resolve, reject) => {
            const img = new Image();

            img.onload = () => {
                URL.revokeObjectURL(objectUrl);
                resolve({ image: img, headers: response.headers });
            };
            img.onerror = (e) => {
                URL.revokeObjectURL(objectUrl);
                reject(e);
            };

            img.src = objectUrl;
        });
    }

    /**
     * Per-pixel placement counts for the running season, as an overlay - or
     * null when it has not changed since `etag`.
     *
     * Revalidated (`cache: "no-cache"`) rather than cache-busted: a new URL
     * every poll meant the browser never had an entry to send `If-None-Match`
     * for, so the endpoint's ETag/304 path never fired and every viewer
     * downloaded the whole PNG every two seconds. The browser adds the
     * conditional header itself - one set by hand would cost a preflight -
     * and answers a 304 with its cached body, so an unchanged map is told
     * apart by its ETag and not decoded again.
     */
    public static async heatmap(
        etag: string | null,
    ): Promise<{ image: HTMLImageElement; etag: string | null } | null> {
        const response = await fetch(
            new URL("/stats/heatmap.png", config.url.api),
            {
                cache: "no-cache",
                signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
            },
        );

        if (!response.ok) throw new Error(`heatmap: ${response.status}`);

        const next = response.headers.get("ETag");
        if (next !== null && next === etag) return null;

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);

        try {
            const image = new Image();
            image.src = objectUrl;
            await image.decode();

            return { image, etag: next };
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
    }

    public static info(): Promise<GameInfo> {
        return AppFetch.get("/game");
    }

    /** Upcoming games, soonest first. Admin-only - unannounced seasons. */
    public static schedule(): Promise<ScheduledGame[]> {
        return AppFetch.get<ScheduledGame[]>("/game/schedule", true);
    }

    // "current" targets whichever game's canvas is live, mirroring the "me"
    // alias on /users/:id.
    public static patchGame(
        state: GameEdit,
        id: string = "current",
    ): Promise<ScheduledGame> {
        return AppFetch.patch<ScheduledGame>(`/game/${id}`, state);
    }

    public static scheduleGame(draft: GameDraft): Promise<ScheduledGame> {
        return AppFetch.post<ScheduledGame>("/game", draft, true);
    }

    public static cancelGame(id: string): Promise<ScheduledGame> {
        return AppFetch.delete<ScheduledGame>(`/game/${id}`);
    }

    /**
     * What the backend has switched on, or null when it would not say.
     *
     * Quiet on purpose, unlike `get()`: an older backend answers 404 here, and
     * that is an ordinary answer ("every feature") rather than an error worth
     * a toast. A failed request is the same answer - the store falls back to
     * how the app behaved before this endpoint existed.
     */
    public static async features(): Promise<string[] | null> {
        try {
            /* Bounded: `/login` waits on this before redirecting, and a
             * request that hangs must not hold the player on a blank page. */
            const response = await fetch(new URL("/features", config.url.api), {
                signal: AbortSignal.timeout(FEATURES_TIMEOUT_MS),
            });
            if (!response.ok) return null;

            const body = (await response.json()) as FeaturesResponse;
            return Array.isArray(body.features) ? body.features : null;
        } catch {
            return null;
        }
    }

    /**
     * Every mode this server can run, in the order they apply.
     *
     * Fetched rather than bundled even though the manifests are shared source:
     * the server can be deployed ahead of this build, and then it knows modes
     * this bundle has never heard of.
     */
    public static modeManifests(): Promise<ModeManifest[]> {
        return AppFetch.get<ModeManifest[]>("/game/modes");
    }

    /**
     * Switches a mode on for the live season - adding one it never declared,
     * or starting one again after it was stopped. Admin+.
     *
     * What resuming gives back depends on how it was stopped: after `freeze`
     * the mode's pixels are still its own and it carries on, after `release`
     * they belong to nobody and it effectively begins again.
     *
     * `trialMs` runs it for a window and then switches it off by itself,
     * releasing its pixels - how a combination of modes gets tried on real
     * players without scheduling a season, which would end the one being
     * played. Absent leaves it on, and clears any window it was already under.
     *
     * `resize` accepts a mode that would resize the live canvas the moment it
     * starts (inflation off its own size ladder). Without it the server
     * refuses such a mode with `InvalidGameState`, since it is the one way a
     * single request destroys a season's art.
     */
    public static enableMode(
        id: string,
        config?: Record<string, unknown>,
        trialMs?: number,
        resize?: boolean,
    ): Promise<ScheduledGame> {
        return AppFetch.put<ScheduledGame>(`/game/current/modes/${id}`, {
            config,
            trialMs,
            resize,
        });
    }

    /**
     * Stops one mode on the live season. Moderator+.
     *
     * `behaviour` rides in the query string rather than a body: `baseFetch`
     * only sends bodies on PATCH/POST/PUT, and that is the right call - a body
     * on DELETE has no defined semantics and anything in the path is free to
     * drop it.
     *
     * `revert` refuses outright rather than falling back to `release` when the
     * canvas was resized inside the rollback window - so a rejection here has
     * changed nothing, and the mode is still running.
     */
    public static disableMode(
        id: string,
        behaviour: ModeStopBehaviour,
    ): Promise<{
        game: ScheduledGame;
        released: number;
        reverted: number;
    }> {
        return AppFetch.delete<{
            game: ScheduledGame;
            released: number;
            reverted: number;
        }>(`/game/current/modes/${id}?behaviour=${behaviour}`);
    }

    public static expandCanvas(
        expansion: CanvasExpansion,
    ): Promise<ScheduledGame> {
        return AppFetch.post<ScheduledGame>("/game/expand", expansion, true);
    }

    public static profile(): Promise<ProfileInfo> {
        return AppFetch.get<ProfileInfo>(`/users/me`, true);
    }

    public static patchProfile(update: ProfilePatch): Promise<ProfileInfo> {
        return AppFetch.patch<ProfileInfo>(`/users/me`, update);
    }

    // Same endpoint as patchProfile, aimed at someone else - the backend
    // requires Moderator+ for any id that isn't "me".
    public static patchUser(
        id: string,
        update: ProfilePatch,
    ): Promise<ProfileInfo> {
        return AppFetch.patch<ProfileInfo>(`/users/${id}`, update);
    }

    // Separate endpoint from patchUser - the backend requires Admin, not
    // Moderator+, and there's no "me" form: an admin never changes their own
    // role through it (see permissions.ts's canEditRole).
    public static patchUserRole(
        id: string,
        role: UserRole,
    ): Promise<ProfileInfo> {
        return AppFetch.patch<ProfileInfo>(`/users/${id}/role`, { role });
    }

    public static userProfile(id: string): Promise<ProfileInfo> {
        return AppFetch.get<ProfileInfo>(`/users/${id}`, true);
    }

    public static search(query: string): Promise<ProfileSearch> {
        return AppFetch.get<ProfileSearch>(
            `/users/search?q=${encodeURIComponent(query)}`,
        );
    }

    /** `point` is the pixel's own coordinate, so it may be negative. */
    public static getPixel(point: {
        x: number;
        y: number;
    }): Promise<PixelInfo> {
        return AppFetch.get<PixelInfo>(`/pixels?x=${point.x}&y=${point.y}`);
    }

    public static banUser(
        id: string,
        reason: string | null,
        until?: number,
    ): Promise<Ban> {
        return AppFetch.post<Ban>("/bans", { id, reason, until }, true);
    }

    public static unbanUser(id: string): Promise<unknown> {
        return AppFetch.delete(`/bans/${id}`);
    }

    public static fill(area: FillArea): Promise<FillArea> {
        return AppFetch.post<FillArea>("/pixels/fill", area, true);
    }

    public static checkBan(id: string): Promise<Ban> {
        return AppFetch.get(`/bans/${id}`, true);
    }

    /**
     * Lifetime totals, achievements and season history. Public - anyone can
     * look up anyone's stats - but `withCredentials` regardless, for the
     * `me` alias, which the backend resolves from the cookie. Behaviour
     * signals are no longer part of this response for anybody; they live in
     * `flaggedSeason` only.
     */
    public static userStats(id: string): Promise<UserStats> {
        return AppFetch.get<UserStats>(`/stats/users/${id}`, true);
    }

    /**
     * Every account a season's calibrated bot-detection signals flagged -
     * Academy+, read-only triage rather than a moderation action (see the
     * backend's `flagged.route.ts`). Live-only: a running season answers
     * from the SPRT verdict, and any other one with `running: false` and no
     * entries, since a rollback - the only thing a verdict could lead to -
     * reaches the running season alone.
     */
    public static flaggedSeason(
        id: string = "current",
        limit = 25,
        skip = 0,
    ): Promise<FlaggedSeason> {
        return AppFetch.get<FlaggedSeason>(
            `/stats/seasons/${id}/flagged?limit=${limit}&skip=${skip}`,
            true,
        );
    }

    /**
     * Reverts everything a player painted in the last `hours` to whatever was
     * underneath it, optionally banning them in the same call.
     *
     * `apply: false` answers "how much would this touch?" without touching
     * anything. Always ask before offering the real thing - the count is the
     * only warning a moderator gets before rewriting a piece of the canvas.
     * The flag is required rather than defaulted precisely so that forgetting
     * it is an error rather than a live rollback.
     */
    public static rollbackUser(body: {
        id: string;
        hours: number;
        apply: boolean;
        ban?: boolean;
        reason?: string | null;
        until?: number | null;
    }): Promise<RollbackResult> {
        return AppFetch.post<RollbackResult>("/pixels/rollback", body, true);
    }

    /** How much canvas each tag currently holds. Public, cached server-side. */
    public static tagStandings(): Promise<TagLeaderboard> {
        return AppFetch.get<TagLeaderboard>("/pixels/tag");
    }

    /**
     * Who holds which sector and every tag's score, for the running season.
     *
     * Quiet, like `features()`: it runs in the background - on a poll, after a
     * reconnect - and through `get()` every failed response raised a toast,
     * one every poll for as long as the server was having a bad time. The
     * store keeps the failure in its own state instead.
     */
    public static async territories(): Promise<TerritoryMap> {
        const response = await fetch(new URL("/territories", config.url.api), {
            signal: AbortSignal.timeout(TERRITORIES_TIMEOUT_MS),
        });

        if (!response.ok) throw new Error(`territories: ${response.status}`);

        return (await response.json()) as TerritoryMap;
    }

    public static tags(limit = 25, skip = 0): Promise<Tag[]> {
        return AppFetch.get<Tag[]>(`/tags?limit=${limit}&skip=${skip}`);
    }

    /**
     * Live tags whose name contains `query`, biggest first.
     *
     * The only way to reach a tag that holds no canvas: the sidebar
     * leaderboard is built from pixel counts, so a tag nobody has painted for
     * never appears there - not even for the person who founded it.
     *
     * The term must be a legal tag name (`isValidTagName`); anything else is a
     * 400, since the search matches names and nothing else can be one.
     */
    public static searchTags(query: string, limit = 10): Promise<Tag[]> {
        return AppFetch.get<Tag[]>(
            `/tags?q=${encodeURIComponent(query)}&limit=${limit}`,
        );
    }

    /* Credentialed even though it is public: the owner gets `pendingRequests`
     * back, which the server only includes for them. */
    public static tag(id: string): Promise<Tag> {
        return AppFetch.get<Tag>(`/tags/${id}`, true);
    }

    public static tagMembers(
        id: string,
        limit = 25,
        skip = 0,
    ): Promise<TagMember[]> {
        return AppFetch.get<TagMember[]>(
            `/tags/${id}/members?limit=${limit}&skip=${skip}`,
        );
    }

    /**
     * Every page of a listing the server pages, in order.
     *
     * The tag panels asked for the first page only and had no way to ask for
     * more, so a tag of thirty showed twenty-five - and the five left out, the
     * newest, could not be kicked, made owner, or have their request answered.
     */
    private static async allPages<T>(
        page: (limit: number, skip: number) => Promise<T[]>,
    ): Promise<T[]> {
        // The server's own ceiling for these listings (tags/types.ts).
        const PAGE = 100;
        const all: T[] = [];

        for (let skip = 0; ; skip += PAGE) {
            const rows = await page(PAGE, skip);
            all.push(...rows);
            if (rows.length < PAGE) return all;
        }
    }

    public static allTagMembers(id: string): Promise<TagMember[]> {
        return AppFetch.allPages((limit, skip) =>
            AppFetch.tagMembers(id, limit, skip),
        );
    }

    public static createTag(draft: TagDraft): Promise<Tag> {
        return AppFetch.post<Tag>("/tags", draft, true);
    }

    public static patchTag(id: string, changes: TagEdit): Promise<Tag> {
        return AppFetch.patch<Tag>(`/tags/${id}`, changes);
    }

    public static disbandTag(id: string): Promise<unknown> {
        return AppFetch.delete(`/tags/${id}`);
    }

    /** `joined` is false when the tag only accepted a request. */
    public static joinTag(id: string): Promise<{ joined: boolean }> {
        return AppFetch.post<{ joined: boolean }>(`/tags/${id}/join`, {}, true);
    }

    /**
     * Withdraws the caller's own pending application.
     *
     * `DELETE` on the path `joinTag` posts to, because it is that request being
     * undone - see the backend's cancel-request.route.ts.
     */
    public static cancelTagRequest(id: string): Promise<unknown> {
        return AppFetch.delete(`/tags/${id}/join`);
    }

    public static leaveTag(id: string): Promise<unknown> {
        return AppFetch.post(`/tags/${id}/leave`, {}, true);
    }

    public static kickTagMember(id: string, userId: string): Promise<unknown> {
        return AppFetch.delete(`/tags/${id}/members/${userId}`);
    }

    public static transferTag(id: string, user: string): Promise<Tag> {
        return AppFetch.post<Tag>(`/tags/${id}/transfer`, { user }, true);
    }

    /** Every pending request - see `allPages`. */
    public static tagRequests(id: string): Promise<TagRequest[]> {
        return AppFetch.allPages((limit, skip) =>
            AppFetch.get<TagRequest[]>(
                `/tags/${id}/requests?limit=${limit}&skip=${skip}`,
                true,
            ),
        );
    }

    public static acceptTagRequest(
        id: string,
        requestId: string,
    ): Promise<{ joined: boolean }> {
        return AppFetch.post<{ joined: boolean }>(
            `/tags/${id}/requests/${requestId}/accept`,
            {},
            true,
        );
    }

    public static rejectTagRequest(
        id: string,
        requestId: string,
    ): Promise<unknown> {
        return AppFetch.post(
            `/tags/${id}/requests/${requestId}/reject`,
            {},
            true,
        );
    }

    /**
     * A refresh in flight, shared across every caller until it settles.
     *
     * `fetch()`'s own `isRefreshing` only dedupes REST calls that went
     * through it - AppWebSocket's reconnect() and reauthorize() call this
     * directly, in parallel with whatever else the page is doing. Without a
     * shared promise, a REST 401 and a socket reconnect landing together sent
     * two concurrent `/auth/refresh` requests; if the backend rotates the
     * refresh cookie on use, the second one loses against a cookie the first
     * already spent, and reads as a session that was never actually gone.
     */
    private static refreshInFlight: Promise<void> | null = null;

    /** When the last refresh actually succeeded, for `refreshTokenUnlessRecent`. */
    private static lastRefreshAt = 0;

    /**
     * When the access token this page holds expires, or 0 when that is not
     * known - before the first refresh of a session, after one was refused,
     * and against a backend old enough to still answer the route with 204.
     *
     * The server's own clock, stored as it was sent. Correcting it for skew
     * would need the response's `Date` header, which is not CORS-safelisted
     * and this origin therefore cannot read; `config.auth.refreshMargin`
     * covers a plausible disagreement and `config.auth.maxTokenTtl` throws out
     * an implausible one. Everything that reads this treats it as a hint that
     * can be wrong - it only ever moves a refresh earlier or suppresses one
     * the 401 path would still catch.
     */
    private static expiresAt = 0;

    /** The armed self-refresh, or null when none is. */
    private static refreshTimer: ReturnType<typeof setTimeout> | null = null;

    /**
     * Bumped by every forgetExpiry(). A refresh already on the wire when the
     * session ended - a logout racing the self-refresh timer - would
     * otherwise land afterwards and arm the timer again for a session that
     * is over.
     */
    private static expiryEpoch = 0;

    public static refreshToken(): Promise<void> {
        if (AppFetch.refreshInFlight) return AppFetch.refreshInFlight;

        const run = AppFetch.doRefreshToken().finally(() => {
            if (AppFetch.refreshInFlight === run)
                AppFetch.refreshInFlight = null;
        });

        AppFetch.refreshInFlight = run;
        return run;
    }

    /**
     * Refreshes unless one succeeded within `maxAgeMs`, for callers that run
     * on a retry loop rather than in answer to a 401.
     *
     * `AppWebSocket.reconnect()` refreshes before *every* attempt, so an
     * outage that drops the socket repeatedly - a phone waking up, a flaky
     * mobile connection - spends one request per attempt on a token that is
     * good for fifteen minutes. The route is rate-limited per IP, and an IP
     * is a household: two devices on one connection share the budget, and
     * both of them reconnecting at once is exactly when it runs out. What
     * came back then was a 429 the client could only read as "your session
     * is gone", which is where the logouts came from.
     */
    public static refreshTokenUnlessRecent(maxAgeMs: number): Promise<void> {
        if (Date.now() - AppFetch.lastRefreshAt < maxAgeMs)
            return Promise.resolve();

        return AppFetch.refreshToken();
    }

    /**
     * Refreshes unless the token is known to have life left in it.
     *
     * What `refreshTokenUnlessRecent` approximates, once the server has told
     * us the answer. "Refreshed within the last minute" was a guess standing
     * in for "still valid", and it is wrong in both directions: a token
     * refreshed fifty seconds ago is good for another fourteen minutes and did
     * not need this request, while one refreshed fifty seconds ago by a page
     * whose clock or session moved underneath it may already be dead.
     *
     * The expiry only ever *suppresses* a refresh here. When it says one is
     * due, the time-based floor still applies - the reconnect loop runs this
     * before every attempt, and a refresh that keeps failing must not spend
     * the route's per-IP budget once per attempt. A successful one moves the
     * expiry and the first branch takes over anyway.
     */
    public static ensureFreshToken(maxAgeMs: number): Promise<void> {
        if (
            AppFetch.expiresAt &&
            Date.now() < AppFetch.expiresAt - config.auth.refreshMargin
        )
            return Promise.resolve();

        return AppFetch.refreshTokenUnlessRecent(maxAgeMs);
    }

    /**
     * Drops the known expiry and the refresh armed against it.
     *
     * Public because a logout is not the only thing that ends a session - the
     * tests reach for it too, since the timer below outlives the call that
     * armed it.
     */
    public static forgetExpiry() {
        AppFetch.expiresAt = 0;
        AppFetch.expiryEpoch++;

        if (AppFetch.refreshTimer) clearTimeout(AppFetch.refreshTimer);
        AppFetch.refreshTimer = null;
    }

    /**
     * Takes the new token's expiry off a successful refresh, if it carries
     * one, and arms the next refresh against it.
     *
     * Read through `text()` rather than `json()` because that is what the rest
     * of this class does and because there may be no body at all: the route
     * answered 204 until the backend started sending `{ expiresAt }`, and this
     * build has to keep working against one that has not. Anything unreadable,
     * absent or implausible leaves the expiry unknown, which is the state the
     * page was in before the field existed.
     */
    private static async readExpiry(response: Response) {
        let expiresAt: unknown;

        try {
            ({ expiresAt } = JSON.parse(await response.text()) as {
                expiresAt?: unknown;
            });
        } catch {
            // No body, or somebody else's - an older backend, a proxy.
        }

        if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt))
            return AppFetch.forgetExpiry();

        /* Already past, or further out than any access token of this server's
         * is: a clock that disagrees by more than this is worth disbelieving,
         * since scheduling against it means either a refresh every few seconds
         * or none for a day. */
        const ttl = expiresAt - Date.now();
        if (ttl <= 0 || ttl > config.auth.maxTokenTtl)
            return AppFetch.forgetExpiry();

        AppFetch.expiresAt = expiresAt;
        AppFetch.scheduleRefresh();
    }

    /**
     * Arms the refresh that keeps the token alive while the tab sits open.
     *
     * The whole point of knowing the expiry: the page stops waiting to be
     * refused. It matters most for the WebSocket, whose identity is fixed at
     * the upgrade - a reconnect that opens with a cookie that expired while
     * the tab was idle refuses every placement until something closes it
     * again, which is the condition `AppWebSocket.reauthorize()` exists to
     * recover from and this is meant to stop happening in the first place.
     *
     * A timer, not a guarantee. A frozen or throttled tab may not run this
     * anywhere near on time, which is what `onWake` is for, and every path
     * that refreshes on demand is still in place behind it.
     */
    private static scheduleRefresh() {
        AppFetch.armRefresh(
            AppFetch.expiresAt - config.auth.refreshMargin - Date.now(),
        );
    }

    private static armRefresh(delay: number) {
        if (AppFetch.refreshTimer) clearTimeout(AppFetch.refreshTimer);

        AppFetch.refreshTimer = setTimeout(
            () => {
                AppFetch.refreshTimer = null;

                AppFetch.refreshToken().catch(() => {
                    /* A 401 has already cleared the expiry in
                     * `doRefreshToken`, so what is left here is a refusal
                     * that said nothing about the session - a 429, a gateway.
                     * Worth one more try while there is still a token to
                     * pre-empt the death of, and nothing once there is not:
                     * from then on the 401 path is the recovery, as it was
                     * before any of this. */
                    if (Date.now() >= AppFetch.expiresAt)
                        return AppFetch.forgetExpiry();

                    AppFetch.armRefresh(config.auth.refreshRetryDelay);
                });
            },
            Math.max(delay, config.auth.minRefreshDelay),
        );
    }

    /**
     * Re-examines the token when the tab comes back to the foreground.
     *
     * A backgrounded tab's timers are throttled and a frozen one's do not run
     * at all, so the refresh armed above is exactly the thing that does not
     * happen across the wake-up it was most needed for. iOS is the extreme
     * case and the one this was reported from: the tab comes back, the socket
     * reconnects, and the refresh that reconnect races is the first time
     * anything looks at the token.
     *
     * Deliberately ahead of that race rather than inside it - the refresh is
     * deduped by `refreshInFlight`, so the reconnect that arrives a moment
     * later joins this one instead of starting a second.
     *
     * Public only because the listener that calls it is registered at module
     * scope, below: this class is entirely static and has no constructor to
     * hang a listener on.
     */
    public static onWake() {
        if (!AppFetch.expiresAt) return;

        if (Date.now() >= AppFetch.expiresAt - config.auth.refreshMargin) {
            AppFetch.refreshToken().catch(() => {});
            return;
        }

        // Not due yet, but the timer that was going to do it may have been
        // pushed anywhere by the freeze. Put it back where it belongs.
        AppFetch.scheduleRefresh();
    }

    private static async doRefreshToken(): Promise<void> {
        const epoch = AppFetch.expiryEpoch;
        const response = await AppFetch.baseFetch({
            url: "/auth/refresh",
            method: "POST",
            withCredentials: true,
        });

        if (response.ok) {
            // The session ended while this was out; its expiry is not ours.
            if (epoch !== AppFetch.expiryEpoch) return;

            AppFetch.lastRefreshAt = Date.now();
            await AppFetch.readExpiry(response);

            return;
        }

        /* Only an actual refusal of the credentials means the session is
         * gone. A 429 (the route is rate-limited per IP, which is per
         * household), a 502 from the tunnel, a gateway timeout - none of
         * those say anything about the refresh cookie, and clearing the
         * profile on them logged people out for a blip they never saw. It
         * read as "the login keeps falling off", most visibly on iOS, where
         * coming back to a suspended tab fires a reconnect storm and a page
         * bootstrap at the same moment.
         *
         * Both directions still throw: the caller asked for a fresh token and
         * has not got one either way. What differs is whether the page now
         * claims to know the player is signed out. */
        if (response.status === 401) {
            const { useProfileStore } = await import("@stores");
            useProfileStore.setState({ user: null });

            /* Whatever this page believed about the token's life, the server
             * has just refused the credential behind it. Leaving the timer
             * armed would keep asking on behalf of a session that is over. */
            AppFetch.forgetExpiry();

            throw new Error("Session expired");
        }

        throw new Error(`Refresh failed: ${response.status}`);
    }

    public static async logout(): Promise<unknown> {
        try {
            return await AppFetch.post("/auth/logout", {}, true);
        } finally {
            // Even when the request itself failed: the page is done with this
            // session either way, and a self-refresh outliving it is noise
            // aimed at a cookie the user asked to be rid of.
            AppFetch.forgetExpiry();
        }
    }

    private static delete = <T extends object>(url: string) =>
        AppFetch.fetch<T>({ url, method: "DELETE", withCredentials: true });

    private static put = <T extends object>(url: string, body: unknown) =>
        AppFetch.fetch<T>({
            url,
            method: "PUT",
            withCredentials: true,
            body,
        });

    private static patch = <T extends object>(
        url: string,
        body: unknown,
        withCredentials = true,
    ) => AppFetch.fetch<T>({ url, method: "PATCH", withCredentials, body });

    private static post = <T extends object>(
        url: string,
        body: unknown,
        withCredentials = false,
    ) => AppFetch.fetch<T>({ url, method: "POST", withCredentials, body });

    private static get = <T extends object>(
        url: string,
        withCredentials = false,
    ) => AppFetch.fetch<T>({ url, method: "GET", withCredentials });

    private static async fetch<T extends object>(options: {
        url: string;
        method: "PATCH" | "POST" | "PUT" | "GET" | "DELETE";
        withCredentials: boolean;
        body?: unknown;
        /**
         * Set on the single retry issued after a refresh, so a request that
         * 401s again right after a successful refresh is treated as a real
         * failure instead of refreshing again - without this, an endpoint
         * that 401s for a reason unrelated to the token looped refresh+retry
         * forever, each pass a fresh `/auth/refresh` request.
         */
        retriedAfterRefresh?: boolean;
    }): Promise<T> {
        const response = await AppFetch.baseFetch(options);

        if (response.status === 401 && !options.retriedAfterRefresh) {
            if (this.isRefreshing) {
                return new Promise<T>((resolve, reject) => {
                    this.refreshSubscribers.push(async (error?) => {
                        if (error) return reject(error);
                        try {
                            resolve(
                                await AppFetch.fetch<T>({
                                    ...options,
                                    retriedAfterRefresh: true,
                                }),
                            );
                        } catch (e) {
                            reject(e);
                        }
                    });
                });
            }

            this.isRefreshing = true;

            try {
                await AppFetch.refreshToken();
            } catch (error) {
                this.isRefreshing = false;
                this.onRefreshFailed(error as Error);

                throw error;
            }

            this.isRefreshing = false;
            this.onTokenRefreshed();

            /* Outside the refresh's own try: the retry failing - a 409, a
             * validation error, anything the request itself earned - is not
             * the refresh failing. It used to land in the same catch, clear
             * `isRefreshing` and reject the waiters of whatever refresh had
             * started since with this request's error. */
            return AppFetch.fetch<T>({
                ...options,
                retriedAfterRefresh: true,
            });
        }

        const text = await response.text();

        /* An empty body is a success only on a success status. Checked before
         * `response.ok` used to be, so a proxy's empty 502 resolved as `{}`:
         * a profile edit blanked the profile and said it had saved, a join
         * said "you joined" to a tag that never heard of it. */
        if (!text) {
            if (response.ok) return {} as T;

            const error: ErrorResponse = {
                statusCode: response.status,
                code: "Unknown",
                message: "notifications.try_reloading_the_page",
            };

            await AppFetch.processError(error);

            throw error;
        }

        /* A body that is not JSON at all - a proxy's HTML 502, a captive
         * portal's login page, a gateway timeout - still has to come back as
         * the `ErrorResponse` every caller catches. Letting `JSON.parse` throw
         * meant the `SyntaxError` escaped *before* `processError` below, so the
         * one moment the backend is unreachable was also the one moment nothing
         * was said about it: callers that read `error.code` found none, and no
         * toast was raised at all. The message is a translation key rather than
         * the body, which at this point is somebody else's HTML. */
        let data: unknown;

        try {
            data = JSON.parse(text);
        } catch {
            const error: ErrorResponse = {
                statusCode: response.status,
                code: "Unknown",
                message: "notifications.try_reloading_the_page",
            };

            await AppFetch.processError(error);

            throw error;
        }

        if (!response.ok) {
            await AppFetch.processError(data as ErrorResponse);

            throw data;
        }

        return data as T;
    }

    private static onTokenRefreshed() {
        this.refreshSubscribers.forEach((callback) => callback());
        this.refreshSubscribers = [];
    }

    private static onRefreshFailed(error: Error) {
        this.refreshSubscribers.forEach((callback) => callback(error));
        this.refreshSubscribers = [];
    }

    private static baseFetch(options: {
        url: string;
        method: "PATCH" | "POST" | "PUT" | "GET" | "DELETE";
        withCredentials: boolean;
        body?: unknown;
    }) {
        const isDataTouched =
            options.method === "PATCH" ||
            options.method === "POST" ||
            options.method === "PUT";
        const headers: HeadersInit = {
            "Content-Type": "application/json",
        };

        return fetch(new URL(options.url, config.url.api), {
            method: options.method,
            headers: isDataTouched ? headers : undefined,
            body: isDataTouched
                ? JSON.stringify(options.body ?? {})
                : undefined,
            credentials: options.withCredentials ? "include" : "omit",
        });
    }

    /**
     * `@stores` is imported dynamically here and in `refreshToken` rather
     * than at module scope - a static import would pull the whole barrel in
     * at *this* module's own load time, and `@classes`'s barrel is what
     * every store imports `AppFetch`/`AppImage`/... through, in the other
     * direction. A dynamic import only resolves once this method actually
     * runs, well after the initial module graph has settled, so it can
     * never race the store side of that cycle the way a static one did.
     */
    private static async processError(error: ErrorResponse) {
        const { useLocaleStore, useNotificationsStore } =
            await import("@stores");

        /* Copy written from the response's own details wins, so a refusal that
         * came with a deadline or a limit says what it was. It declines when
         * the field it needs is missing, which is what falls through to the
         * static entry below. */
        let notification =
            ServerNotificationDetailsMap[error.code]?.(
                error.details ?? {},
                useLocaleStore.getState().locale,
            ) ?? ServerNotificationMap[error.code];

        if (!notification) {
            notification = {
                title: "notifications.unknown_error_s",
                message: error.message,
            };
        }

        useNotificationsStore
            .getState()
            .addNotification({ ...notification, type: "error" });
    }
}

window.AppFetch = AppFetch;

/* Registered here rather than inside the class because `AppFetch` is entirely
 * static and has no moment of construction to hang it on. `AppWebSocket` keeps
 * its own listener for the same event: the two answer different questions -
 * whether the connection is worth another attempt, and whether the credential
 * it would attempt with is still alive - and the socket's returns early while
 * the connection still looks healthy, which is precisely the case where a
 * token quietly expired underneath it. */
if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") AppFetch.onWake();
    });
}
