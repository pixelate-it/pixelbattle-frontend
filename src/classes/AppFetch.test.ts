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
