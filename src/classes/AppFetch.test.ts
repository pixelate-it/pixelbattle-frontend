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
