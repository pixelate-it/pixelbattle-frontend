import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { AppImage } from "@classes";
import { AppOverlay } from "@classes/AppOverlay";
import { Point } from "@classes/Point";
import type { GameInfo } from "@interfaces";
import {
    useCoordinatesStore,
    useHeatmapStore,
    useInfoStore,
    useOverlayStore,
    usePlaceStore,
    useTimeTravelStore,
} from "@stores";
import { KeyEventType } from "@utils";
import { bus } from "@utils/events";

import { placePixel } from "../internal/PlacePixelPlacer";
import { PlaceApp } from "./PlaceApp";

// Keep Planar's camera and pointer handling, but skip WebGL in jsdom.
vi.mock(import("@pixelate-it/planar"), async (importOriginal) => {
    const planar = await importOriginal();
    return {
        ...planar,
        Renderer: class {
            camera = new planar.Camera();
            constructor() {
                this.camera.resize(100, 100);
            }
            destroy() {}
        } as unknown as typeof planar.Renderer,
    };
});
vi.mock("../internal/PlacePixelPlacer", () => ({ placePixel: vi.fn() }));

let canvas: HTMLCanvasElement;
let app: PlaceApp;

function press(key: KeyEventType) {
    bus.emit("place:key_down", { key, shiftKey: false });
}

beforeEach(async () => {
    canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 100, 100),
    );
    useInfoStore.setState({
        info: {
            canvas: { minX: 0, minY: 0, width: 100, height: 100 },
        } as GameInfo,
    });
    usePlaceStore.setState({
        image: { size: new Point(100, 100) } as AppImage,
    });
    app = (await PlaceApp.create({ current: canvas }))!;
    app.renderer.camera.set(20, 20, 1);
});

afterEach(() => {
    app.destroy();
    useInfoStore.setState({ info: null });
    usePlaceStore.setState({ image: null });
    useCoordinatesStore.getState().removeCoordinates();
    useOverlayStore.setState(useOverlayStore.getInitialState());
    useTimeTravelStore.setState(useTimeTravelStore.getInitialState());
    useHeatmapStore.getState().hide();
    vi.restoreAllMocks();
    vi.clearAllMocks();
});

function hoverCenter() {
    canvas.dispatchEvent(
        new PointerEvent("pointermove", { clientX: 50, clientY: 50 }),
    );
}

it("places under a stationary pointer immediately after centering on a stencil", () => {
    const stencil = new AppOverlay(
        { size: new Point(10, 10) } as AppImage,
        "test",
        new Point(65, 65),
        new Blob(),
    );
    useOverlayStore.setState({ overlays: [stencil], current: 0 });
    hoverCenter();
    expect(useCoordinatesStore.getState().coordinates).toEqual(
        new Point(20, 20),
    );

    press(KeyEventType.CENTER_ON_OVERLAY);
    press(KeyEventType.PUT_PIXEL);

    expect(placePixel).toHaveBeenCalledWith(app, new Point(70, 70));
});

it("clears the target outside the board and forgets the pointer on leave", () => {
    hoverCenter();
    app.renderer.camera.set(-10, 20);
    press(KeyEventType.PUT_PIXEL);
    expect(placePixel).not.toHaveBeenCalled();

    app.renderer.camera.set(25, 30);
    press(KeyEventType.PUT_PIXEL);
    expect(placePixel).toHaveBeenCalledWith(app, new Point(25, 30));

    canvas.dispatchEvent(new Event("pointerleave"));
    app.renderer.camera.set(30, 30);
    press(KeyEventType.PUT_PIXEL);
    expect(placePixel).toHaveBeenCalledTimes(1);
});

it("only lets the heatmap shortcut show live data outside time travel", () => {
    press(KeyEventType.TOGGLE_HEATMAP);
    expect(useHeatmapStore.getState().visible).toBe(true);
    useTimeTravelStore.getState().open(100, 200);
    press(KeyEventType.TOGGLE_HEATMAP);
    expect(useHeatmapStore.getState().visible).toBe(false);
});
