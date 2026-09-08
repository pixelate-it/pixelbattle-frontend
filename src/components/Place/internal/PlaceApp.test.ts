import { describe, it, expect, vi, beforeEach } from "vitest";
import type { RefObject } from "preact";

vi.mock("pixi.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("pixi.js")>();

    class FakeApplication {
        stage = { addChild: vi.fn() };
        renderer = { events: {}, resize: vi.fn() };
        // The held-key zoom runs on the ticker (see PlaceApp.onZoomTick).
        ticker = { add: vi.fn(), remove: vi.fn(), deltaMS: 16 };
        async init() {}
        destroy() {}
    }

    return { ...actual, Application: FakeApplication };
});

vi.mock("pixi-viewport", () => {
    class FakeViewport {
        worldWidth = 0;
        worldHeight = 0;
        scale = { x: 4, y: 4 };
        plugins = { pause: vi.fn(), resume: vi.fn() };
        on = vi.fn().mockReturnThis();
        off = vi.fn();
        emit = vi.fn();
        drag = vi.fn().mockReturnThis();
        pinch = vi.fn().mockReturnThis();
        wheel = vi.fn().mockReturnThis();
        clampZoom = vi.fn().mockReturnThis();
        setZoom = vi.fn();
        destroy = vi.fn();
    }
    return { Viewport: FakeViewport };
});

vi.mock("./viewportLock", () => ({ applyViewportLock: vi.fn() }));

const { PlaceApp } = await import("./PlaceApp");
const { useInfoStore, usePickerStore, useSettingsStore } =
    await import("@stores");
const { bus } = await import("@utils/events");
const { KeyEventType } = await import("@utils");
const { config } = await import("@config");

function refTo(canvas: HTMLCanvasElement | null): RefObject<HTMLCanvasElement> {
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

describe("held-key zoom", () => {
    beforeEach(() => {
        useInfoStore.setState({ info: {} as never });
        usePickerStore.setState({
            isEnabled: {
                color: false,
                profile: false,
                lock: false,
                bypassCooldown: false,
            },
        });
        useSettingsStore.setState({ zoomSpeed: 2 });
    });

    /** Builds an app and hands back its viewport and its ticker callback. */
    async function mount() {
        const canvas = document.createElement("canvas");
        vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
            width: 100,
            height: 100,
        } as DOMRect);

        const app = (await PlaceApp.create(refTo(canvas)))!;
        const ticker = app.app.ticker as unknown as {
            add: ReturnType<typeof vi.fn>;
        };

        return {
            app,
            viewport: app.viewport as unknown as {
                scale: { x: number };
                setZoom: ReturnType<typeof vi.fn>;
            },
            // The frame callback, as the ticker would call it.
            frame: ticker.add.mock.calls[0][0] as () => void,
        };
    }

    it("zooms while the key is held and stops on its release", async () => {
        const { app, viewport, frame } = await mount();

        bus.emit("place:key_down", {
            shiftKey: false,
            key: KeyEventType.ZOOM_IN,
        });
        frame();

        // 2x per second, 16ms of frame: 4 * 2 ** 0.016.
        expect(viewport.setZoom).toHaveBeenCalledTimes(1);
        expect(viewport.setZoom.mock.calls[0][0]).toBeCloseTo(
            4 * 2 ** (16 / 1000),
            5,
        );

        bus.emit("place:key_up", {
            shiftKey: false,
            key: KeyEventType.ZOOM_IN,
        });
        frame();

        expect(viewport.setZoom).toHaveBeenCalledTimes(1);
        app.destroy();
    });

    it("zooms out for ZOOM_OUT", async () => {
        const { app, viewport, frame } = await mount();

        bus.emit("place:key_down", {
            shiftKey: false,
            key: KeyEventType.ZOOM_OUT,
        });
        frame();

        expect(viewport.setZoom.mock.calls[0][0]).toBeLessThan(4);
        app.destroy();
    });

    /* The lock is one button over the whole camera. Pausing the viewport's own
     * drag/wheel/pinch plugins says nothing about a path that never goes
     * through them, so this would otherwise zoom a canvas the player has
     * explicitly pinned. */
    it("does nothing while the canvas position is locked", async () => {
        const { app, viewport, frame } = await mount();

        usePickerStore.setState({
            isEnabled: {
                color: false,
                profile: false,
                lock: true,
                bypassCooldown: false,
            },
        });
        bus.emit("place:key_down", {
            shiftKey: false,
            key: KeyEventType.ZOOM_IN,
        });
        frame();

        expect(viewport.setZoom).not.toHaveBeenCalled();
        app.destroy();
    });

    /* Both directions held cancel out rather than one winning, so letting go
     * of one leaves the other still running. */
    it("holds still while both directions are down", async () => {
        const { app, viewport, frame } = await mount();

        for (const key of [KeyEventType.ZOOM_IN, KeyEventType.ZOOM_OUT])
            bus.emit("place:key_down", { shiftKey: false, key });
        frame();

        expect(viewport.setZoom).not.toHaveBeenCalled();

        bus.emit("place:key_up", {
            shiftKey: false,
            key: KeyEventType.ZOOM_OUT,
        });
        frame();

        expect(viewport.setZoom).toHaveBeenCalledTimes(1);
        app.destroy();
    });

    it("stops at the zoom the viewport clamps to", async () => {
        const { app, viewport, frame } = await mount();

        viewport.scale.x = config.zoom.clamp.maxScale;
        bus.emit("place:key_down", {
            shiftKey: false,
            key: KeyEventType.ZOOM_IN,
        });
        frame();

        expect(viewport.setZoom).not.toHaveBeenCalled();
        app.destroy();
    });
});
