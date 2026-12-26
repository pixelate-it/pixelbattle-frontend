import {
    Camera,
    type Input,
    type Layer,
    type Renderer,
} from "@pixelate-it/planar";
import { afterEach, expect, it, vi } from "vitest";

import type { AppImage } from "@classes";
import { AppOverlay } from "@classes/AppOverlay";
import { Point } from "@classes/Point";
import { config } from "@config";
import {
    OverlayViewMode,
    useInfoStore,
    useOverlayStore,
    usePickerStore,
    usePlaceStore,
    useSettingsStore,
} from "@stores";
import { KeyEventType } from "@utils";
import { bus } from "@utils/events";

import { CameraControls } from "./CameraControls";
import { Cursor } from "./Cursor";
import { PlaceApp } from "./PlaceApp";
import { Tools } from "./Tools";

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();

    useInfoStore.setState({ info: null });
    useOverlayStore.setState(useOverlayStore.getInitialState());
    usePlaceStore.setState({ image: null });
    usePickerStore.setState(usePickerStore.getInitialState());
    useSettingsStore.setState(useSettingsStore.getInitialState());
});

it("skips initialization if the canvas unmounts while waiting for game info", async () => {
    const ref = {
        current: document.createElement("canvas") as HTMLCanvasElement | null,
    };
    useInfoStore.setState({ info: {} as never });

    const pending = PlaceApp.create(ref);
    ref.current = null;

    await expect(pending).resolves.toBeNull();
});

it("zooms while held, stops at the limit and respects opposite keys and lock", () => {
    const camera = new Camera({ minZoom: 1, maxZoom: 1.1 });
    const controls = new CameraControls(camera);
    const plus = { key: KeyEventType.ZOOM_IN, shiftKey: false };
    const minus = { key: KeyEventType.ZOOM_OUT, shiftKey: false };

    useSettingsStore.setState({ zoomSpeed: 2 });

    try {
        bus.emit("place:key_down", plus);
        expect(controls.advance(100)).toBe(true);
        expect(camera.zoom).toBeGreaterThan(1);

        bus.emit("place:key_down", minus);
        expect(controls.advance(100)).toBe(false);

        bus.emit("place:key_up", minus);
        controls.advance(100);
        expect(camera.zoom).toBe(1.1);
        expect(controls.advance(100)).toBe(false);

        bus.emit("place:key_up", plus);
        usePickerStore.getState().toggle("lock");
        bus.emit("place:key_down", minus);
        expect(controls.advance(100)).toBe(false);

        usePickerStore.getState().toggle("lock");
        expect(controls.advance(100)).toBe(true);
        expect(camera.zoom).toBeLessThan(1.1);

        bus.emit("place:key_up", minus);
        expect(controls.advance(100)).toBe(false);
    } finally {
        controls.destroy();
    }
});

it.each([
    [config.zoom.clamp.maxScale, 1.2],
    [config.zoom.clamp.minScale, 1 / 1.2],
])("reverses the wheel immediately at zoom %s", (limit, factor) => {
    const { minScale, maxScale } = config.zoom.clamp;
    const camera = new Camera({ minZoom: minScale, maxZoom: maxScale });
    const controls = new CameraControls(camera);
    camera.set(0, 0, limit);

    try {
        for (let i = 0; i < 2; i++) {
            controls.wheel(0, 0, factor);
            controls.advance(16);
            expect(camera.zoom).toBe(limit);
        }

        controls.wheel(0, 0, 1 / factor);
        controls.advance(16);
        expect(camera.zoom).not.toBe(limit);
        for (let i = 1; i < config.camera.wheelSmoothFrames; i++)
            controls.advance(16);
        expect(camera.zoom).toBeCloseTo(limit / factor);
    } finally {
        controls.destroy();
    }
});

it("settles on the pixel center, wakes for a shake and stops when hidden", () => {
    useSettingsStore.setState({ cursorMode: "smooth-visible" });

    const cursor = new Cursor();
    const layers: Layer[] = [];
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const draw = () => {
        layers.length = 0;
        return cursor.draw(layers, 16);
    };

    try {
        cursor.hover(new Point(1, 1));
        expect(draw()).toBe(false);

        cursor.hover(new Point(50, 1));
        expect(draw()).toBe(true);

        for (let i = 0; i < 30; i++) draw();

        expect(draw()).toBe(false);
        expect(layers[1].x! + layers[1].width! / 2).toBe(50.5);

        cursor.shake();
        expect(draw()).toBe(true);
        now.mockReturnValue(config.time.shake + 1);

        for (let i = 0; i < 30; i++) draw();

        expect(draw()).toBe(false);
        cursor.out();
        expect(draw()).toBe(false);
        expect(layers).toHaveLength(0);
    } finally {
        cursor.destroy();
    }
});

it("only cancels a stencil move when the cancel button is on top", () => {
    const camera = new Camera();
    const tools = new Tools({ camera } as Renderer, { options: {} } as Input);
    const image = { size: new Point(20, 20) } as AppImage;
    const original = new Point(5, 5);
    const moved = new Point(10, 16);
    const lower = new AppOverlay(image, "a", original.clone(), new Blob());
    const upper = new AppOverlay(image, "b", new Point(10, 10), new Blob());
    usePlaceStore.setState({ image });
    useOverlayStore.setState({
        overlays: [lower, upper],
        viewMode: OverlayViewMode.All,
    });
    const overlays = useOverlayStore.getState();
    overlays.pickUp(0);
    overlays.setPosition(moved);

    const event = { pointerId: 1, button: 0 } as PointerEvent;
    const screen = camera.worldToScreen(18, 12);
    const tap = () => {
        tools.down(event, screen);
        tools.up(event, screen, false);
    };

    try {
        tap();
        expect(lower.position).toEqual(moved);
        expect(useOverlayStore.getState().draggingMode).toBe(true);

        useOverlayStore.setState({ viewMode: OverlayViewMode.Single });
        tap();
        expect(lower.position).toEqual(original);
        expect(useOverlayStore.getState().draggingMode).toBe(false);
    } finally {
        tools.destroy();
    }
});

it.each([OverlayViewMode.All, OverlayViewMode.Single])(
    "only picks up a visible stencil and drags it without lifting the pointer (mode %s)",
    (viewMode) => {
        vi.useFakeTimers();

        const camera = new Camera();
        const input = { options: {}, capture: vi.fn() };
        const tools = new Tools(
            { camera } as Renderer,
            input as unknown as Input,
        );
        const image = { size: new Point(10, 10) } as AppImage;
        const second = new AppOverlay(
            image,
            "b",
            new Point(30, 30),
            new Blob(),
        );

        usePlaceStore.setState({ image });
        useOverlayStore.setState({
            overlays: [
                new AppOverlay(image, "a", new Point(), new Blob()),
                second,
            ],
            current: 0,
            viewMode,
        });

        const event = { pointerId: 1, button: 0 } as PointerEvent;
        const start = camera.worldToScreen(35, 32);
        const end = camera.worldToScreen(45, 40);

        try {
            tools.down(event, start);
            vi.advanceTimersByTime(config.time.overlayPress);

            const visible = viewMode === OverlayViewMode.All;

            expect(useOverlayStore.getState().draggingMode).toBe(visible);
            expect(input.capture).toHaveBeenCalledTimes(visible ? 1 : 0);

            tools.move(1, end, new Point(45, 40));
            tools.up(event, end, false);

            expect(second.position).toEqual(
                visible ? new Point(40, 38) : new Point(30, 30),
            );

            useOverlayStore.getState().toggleVisible();
            expect(tools.stencils.hit(second.position)).toBe(-1);
            expect(useOverlayStore.getState().draggingMode).toBe(visible);
        } finally {
            tools.destroy();
        }
    },
);
