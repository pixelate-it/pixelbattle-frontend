import { describe, it, expect, vi, beforeEach } from "vitest";
import type { RefObject } from "preact";

vi.mock("pixi.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("pixi.js")>();

    class FakeApplication {
        stage = { addChild: vi.fn() };
        renderer = { events: {}, resize: vi.fn() };
        async init() {}
        destroy() {}
    }

    return { ...actual, Application: FakeApplication };
});

vi.mock("pixi-viewport", () => {
    class FakeViewport {
        worldWidth = 0;
        worldHeight = 0;
        plugins = { pause: vi.fn(), resume: vi.fn() };
        on = vi.fn().mockReturnThis();
        off = vi.fn();
        drag = vi.fn().mockReturnThis();
        pinch = vi.fn().mockReturnThis();
        wheel = vi.fn().mockReturnThis();
        clampZoom = vi.fn().mockReturnThis();
        destroy = vi.fn();
    }
    return { Viewport: FakeViewport };
});

vi.mock("./viewportLock", () => ({ applyViewportLock: vi.fn() }));

const { PlaceApp } = await import("./PlaceApp");
const { useInfoStore } = await import("@stores");

function refTo(
    canvas: HTMLCanvasElement | null,
): RefObject<HTMLCanvasElement> {
    return { current: canvas } as RefObject<HTMLCanvasElement>;
}

describe("PlaceApp.create", () => {
    beforeEach(() => {
        // Truthy is enough - whenSettled() only cares whether info is known,
        // not its shape.
        useInfoStore.setState({ info: {} as never });
    });

    it("builds the app once the canvas origin has settled", async () => {
        const canvas = document.createElement("canvas");
        vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
            width: 100,
            height: 100,
        } as DOMRect);

        const app = await PlaceApp.create(refTo(canvas));

        expect(app).not.toBeNull();
        app?.destroy();
    });

    /* <Place> mounts from its own effect and races bootstrap()'s fetches
     * (whenSettled() is what create() awaits first), so the canvas can be
     * gone - a fast unmount - by the time that wait resolves. Dereferencing
     * it unconditionally threw a TypeError that the caller's un-awaited
     * async IIFE turned into an unhandled rejection. */
    it("returns null instead of throwing when the canvas is gone by the time info settles", async () => {
        await expect(PlaceApp.create(refTo(null))).resolves.toBeNull();
    });
});
