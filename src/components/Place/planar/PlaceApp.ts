import { Input, Renderer, type Point as Position } from "@pixelate-it/planar";
import type { RefObject } from "preact";

import type { AppColor } from "@classes";
import { Point } from "@classes/Point";
import { config } from "@config";
import {
    displayedCorner,
    useCooldownStore,
    useGridStore,
    useHeatmapStore,
    useInfoStore,
    useModalStore,
    useModesStore,
    useNotificationsStore,
    useOverlayStore,
    usePaletteStore,
    usePickerStore,
    usePlaceStore,
    useSettingsStore,
    useSnapshotStore,
    type PlaceState,
} from "@stores";
import {
    ClientNotificationMap,
    copyPixelLink,
    isTouchDevice,
    KeyEventType,
    toRender,
    type PlaceKeyEvent,
} from "@utils";
import { bus } from "@utils/events";
import { requestPlaceFrame, watchPlaceFrame } from "@utils/placeFrame";

import { isOutsideCanvas } from "../internal/canvasBounds";
import { pickColorAt } from "../internal/pickColorAt";
import { applyColorPick } from "../internal/PlaceColorPicker";
import { placePixel } from "../internal/PlacePixelPlacer";
import { openProfilePicker } from "../internal/PlaceProfilePicker";

import { Board } from "./Board";
import { CameraControls } from "./CameraControls";
import { Cursor } from "./Cursor";

export class PlaceApp {
    readonly renderer: Renderer;

    private readonly controls: CameraControls;
    private readonly cursor = new Cursor();
    private readonly input: Input;
    private readonly subscriptions: (() => void)[] = [];

    private board?: Board;

    static async create(ref: RefObject<HTMLCanvasElement | null>) {
        await useInfoStore.getState().whenSettled();

        return ref.current ? new PlaceApp(ref.current) : null;
    }

    private constructor(private canvas: HTMLCanvasElement) {
        const { minScale, maxScale } = config.zoom.clamp;

        this.renderer = new Renderer(canvas, {
            minZoom: minScale,
            maxZoom: maxScale,
            background: config.defaults.colors.background.toNumber(),
            schedule: requestPlaceFrame,
            animate: this.compose,
        });

        const camera = this.renderer.camera;
        const threshold = config.camera.tapThreshold;

        this.controls = new CameraControls(camera);
        this.input = new Input(canvas, camera, {
            threshold: isTouchDevice() ? threshold.touch : threshold.mouse,
            zoom: this.controls.wheel,
            down: () => this.controls.interrupt(),
            move: this.move,
            tap: this.tap,
        });

        this.lock();
        this.subscriptions.push(
            watchPlaceFrame((time) => this.renderer.render(time)),
            usePickerStore.subscribe(this.lock),
            useSettingsStore.subscribe(requestPlaceFrame),
            usePaletteStore.subscribe(requestPlaceFrame),
            useModesStore.subscribe(requestPlaceFrame),
            useGridStore.subscribe(requestPlaceFrame),
            useSnapshotStore.subscribe(requestPlaceFrame),
            useOverlayStore.subscribe(requestPlaceFrame),
        );

        usePickerStore.getState().subOnKeyboard();

        bus.on("place:key_down", this.key);
        bus.on("place:shift", this.shift);

        canvas.addEventListener("pointerleave", this.cursor.leave);
        canvas.addEventListener("contextmenu", this.contextMenu);
        window.addEventListener("resize", this.resize);
    }

    load(place: PlaceState) {
        const image = place.image;

        if (!image || this.board) return;

        this.board = new Board(this.renderer, image);
        this.controls.restore(image.size.x, image.size.y);

        requestPlaceFrame();
    }

    private compose = (ms: number) => {
        if (!this.board) return false;

        const moving = this.controls.advance(ms);
        const { layers } = this.renderer;

        layers.length = 0;
        this.board.draw();
        this.board.drawGrid();

        const animating = this.cursor.draw(layers, ms);

        return moving || animating;
    };

    private shift = ({ x, y }: Position) => {
        const camera = this.renderer.camera;

        camera.set(camera.x + x, camera.y + y);
    };

    private lock = () => {
        const enabled = !usePickerStore.getState().isEnabled.lock;
        const options = this.input.options;

        options.pan = enabled;
        options.wheel = enabled;
        options.pinch = enabled;

        requestPlaceFrame();
    };

    private resize = () => {
        const { width, height } = this.canvas.getBoundingClientRect();

        if (width && height) this.renderer.resize(width, height);
    };

    private contextMenu = (event: Event) => event.preventDefault();

    private pixel(screen: Position) {
        const image = usePlaceStore.getState().image;
        if (!image) return null;

        const p = this.renderer.camera.screenToWorld(screen.x, screen.y);

        return isOutsideCanvas(p, image.size)
            ? null
            : new Point(Math.floor(p.x), Math.floor(p.y));
    }

    private move = (_event: PointerEvent, screen: Position) => {
        const pixel = this.pixel(screen);

        if (pixel) this.cursor.move(pixel);
        else this.cursor.leave();
    };

    private tap = (event: PointerEvent, screen: Position) => {
        const point = this.pixel(screen);
        const step = useSnapshotStore.getState().currentStep;

        if (!point || step === "capturing" || step === "first_capture") return;
        if (useOverlayStore.getState().draggingMode) return;

        const { profile, color } = usePickerStore.getState().isEnabled;

        if (event.button === 0 && profile) openProfilePicker(point);
        else if (event.button === 2 || (event.button === 0 && color))
            applyColorPick(pickColorAt(point));
        else if (event.button === 0) this.place(point);
    };

    private place(point: Point) {
        // The cursor reuses its target. The acknowledgement must keep the original position.
        const reason = placePixel(this, point.clone());

        if (!reason) return;

        useNotificationsStore.getState().addNotification({
            ...ClientNotificationMap[reason],
            type: "error",
        });

        this.cursor.shake();
    }

    setSquare(point: Point, color: AppColor) {
        usePlaceStore.getState().image?.setPixel(point, color);
        this.cursor.hover(point);
        useCooldownStore.getState().start();
    }

    revertSquare(point: Point, color: AppColor) {
        usePlaceStore.getState().image?.setPixel(point, color);
    }

    private key = ({ key }: PlaceKeyEvent) => {
        const overlays = useOverlayStore.getState();

        switch (key) {
            case KeyEventType.TOGGLE_HEATMAP:
                return useHeatmapStore.getState().toggle();
            case KeyEventType.TOGGLE_SNAPSHOT:
                return useSnapshotStore.getState().uiToggle();
            case KeyEventType.DISABLE_SNAPSHOT:
                return useSnapshotStore.getState().setStep("disabled");
            case KeyEventType.NEXT_OVERLAY:
                return overlays.cycleImage();
            case KeyEventType.TOGGLE_OVERLAYS:
                return overlays.nextMode();
            case KeyEventType.TOGGLE_OVERLAY_VISIBLE:
                return overlays.toggleVisible();
            case KeyEventType.CENTER_ON_OVERLAY: {
                const current = overlays.overlays[overlays.current];

                if (!current) return;

                const point = toRender(current.position, displayedCorner());
                const size = current.image.size;

                return this.renderer.camera.set(
                    point.x + size.x / 2,
                    point.y + size.y / 2,
                );
            }
        }

        const point = this.cursor.pixel;

        if (!point || useModalStore.getState().modal) return;

        switch (key) {
            case KeyEventType.COPY_LINK:
                void copyPixelLink(point, displayedCorner());
                break;
            case KeyEventType.COLOR_PICK:
                applyColorPick(pickColorAt(point));
                break;
            case KeyEventType.PROFILE_PICK:
                openProfilePicker(point.clone());
                break;
            case KeyEventType.PUT_PIXEL:
                this.place(point);
        }
    };

    destroy() {
        window.removeEventListener("resize", this.resize);
        this.canvas.removeEventListener("pointerleave", this.cursor.leave);
        this.canvas.removeEventListener("contextmenu", this.contextMenu);

        bus.off("place:key_down", this.key);
        bus.off("place:shift", this.shift);

        usePickerStore.getState().unsubOnKeyboard();

        for (const unsubscribe of this.subscriptions) unsubscribe();

        this.cursor.destroy();
        this.input.destroy();
        this.controls.destroy();
        this.board?.destroy();
        this.renderer.destroy();
    }
}
