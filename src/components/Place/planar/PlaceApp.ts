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
    useNoticeStore,
    useOverlayStore,
    usePaletteStore,
    usePickerStore,
    usePlaceStore,
    useSettingsStore,
    useSnapshotStore,
    useTimeTravelStore,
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
import { requestPlaceFrame } from "@utils/placeFrame";

import { isOutsideCanvas } from "../internal/canvasBounds";
import { pickColorAt } from "../internal/pickColorAt";
import { applyColorPick } from "../internal/PlaceColorPicker";
import { placePixel } from "../internal/PlacePixelPlacer";
import { openProfilePicker } from "../internal/PlaceProfilePicker";

import { watchPlanarFrame } from "./observer";
import { Tools } from "./Tools";
import { Guides } from "./Guides";
import { Notice } from "./Notice";
import { Board } from "./Board";
import { CameraControls } from "./CameraControls";
import { Cursor } from "./Cursor";

export class PlaceApp {
    readonly renderer: Renderer;

    private readonly controls: CameraControls;
    private readonly cursor = new Cursor();
    private readonly input: Input;
    private readonly subscriptions: (() => void)[] = [];

    private readonly tools: Tools;
    private readonly guides: Guides;
    private readonly notice: Notice;
    private readonly world = new Point();
    private readonly hovered = new Point();
    private pointer?: Point;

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
            down: (event, screen) => {
                this.controls.interrupt();

                return this.tools.down(event, screen);
            },
            up: (event, screen, cancelled) => {
                this.tools.up(event, screen, cancelled);

                if (cancelled || event.pointerType === "touch") this.leave();

                this.canvas.style.cursor = "";
            },
            move: this.move,
            tap: this.tap,
        });

        this.tools = new Tools(this.renderer, this.input);
        this.guides = new Guides(this.renderer);
        this.notice = new Notice(this.renderer);

        this.lock();
        this.subscriptions.push(
            watchPlanarFrame((time) => this.renderer.render(time)),
            usePickerStore.subscribe(this.lock),
            useSettingsStore.subscribe(requestPlaceFrame),
            usePaletteStore.subscribe(requestPlaceFrame),
            useModesStore.subscribe(requestPlaceFrame),
            useGridStore.subscribe(requestPlaceFrame),
            useSnapshotStore.subscribe(requestPlaceFrame),
            useNoticeStore.subscribe(requestPlaceFrame),
        );

        usePickerStore.getState().subOnKeyboard();

        bus.on("place:key_down", this.key);
        bus.on("place:shift", this.shift);

        canvas.addEventListener("pointerleave", this.leave);
        canvas.addEventListener("contextmenu", this.contextMenu);
        window.addEventListener("resize", this.resize);
    }

    get view() {
        return this.controls.view;
    }

    load(place: PlaceState) {
        const image = place.image;

        if (!image || this.board) return;

        this.board = new Board(this.renderer, image);
        this.controls.restore(image.size.x, image.size.y);

        requestPlaceFrame();
    }

    private compose = (ms: number) => {
        const size = usePlaceStore.getState().image?.size;

        if (!this.board || !size) return false;

        const moving = this.controls.advance(ms);
        if (this.pointer) this.refreshHover(this.pointer);
        const { layers } = this.renderer;

        layers.length = 0;
        this.notice.drawTab(size.x);
        this.board.draw();
        this.guides.drawSectors(size);
        this.board.drawGrid();
        this.guides.drawFrame();
        this.tools.stencils.draw();

        const selecting = this.tools.selection.draw(layers, size);
        const animating = this.cursor.draw(layers, ms);

        this.notice.drawCard();

        return moving || selecting || animating;
    };

    private shift = ({ x, y }: Position) => {
        const camera = this.renderer.camera;

        camera.set(camera.x + x, camera.y + y);
        this.tools.selection.shift({ x, y });

        const pixel = this.cursor.pixel;
        if (pixel) this.cursor.move(new Point(pixel.x + x, pixel.y + y));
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

    private leave = () => {
        this.pointer = undefined;
        this.cursor.leave();
    };

    // The camera can move without a pointer event. Reproject before drawing
    // and before a shortcut that can arrive ahead of the next frame.
    private refreshHover({ x, y }: Position) {
        const p = this.renderer.camera.screenToWorld(x, y, this.world);
        const size = usePlaceStore.getState().image?.size;

        if (!size || isOutsideCanvas(p, size)) {
            this.cursor.leave();
        } else {
            this.cursor.move(
                this.hovered.set(Math.floor(p.x), Math.floor(p.y)),
            );
        }

        return p;
    }

    private move = (event: PointerEvent, screen: Position) => {
        const { camera } = this.renderer;
        // Planar reuses its screen point for other events, including wheel.
        (this.pointer ??= new Point()).copyFrom(screen);
        const p = this.refreshHover(screen);

        this.tools.move(event.pointerId, screen, p);

        const grip = this.tools.selection.cursor(p, camera.zoom);
        const dragging = event.buttons === 1 && this.input.options.pan;
        const cursor = grip || (dragging ? "grabbing" : "");
        if (this.canvas.style.cursor !== cursor)
            this.canvas.style.cursor = cursor;
    };

    private tap = (event: PointerEvent, screen: Position) => {
        const size = usePlaceStore.getState().image?.size;
        const p = this.renderer.camera.screenToWorld(screen.x, screen.y);

        if (!size || isOutsideCanvas(p, size)) {
            if (event.button === 0) this.notice.tap(p);
            return;
        }

        const point = new Point(Math.floor(p.x), Math.floor(p.y));
        const step = useSnapshotStore.getState().currentStep;

        if (step === "capturing" || step === "first_capture") return;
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
        this.cursor.move(point);
        useCooldownStore.getState().start();
    }

    revertSquare(point: Point, color: AppColor) {
        usePlaceStore.getState().image?.setPixel(point, color);
    }

    private key = ({ key }: PlaceKeyEvent) => {
        const overlays = useOverlayStore.getState();

        switch (key) {
            case KeyEventType.TOGGLE_HEATMAP:
                if (useTimeTravelStore.getState().active) return;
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

        if (this.pointer) this.refreshHover(this.pointer);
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
        this.canvas.removeEventListener("pointerleave", this.leave);
        this.canvas.removeEventListener("contextmenu", this.contextMenu);

        bus.off("place:key_down", this.key);
        bus.off("place:shift", this.shift);

        usePickerStore.getState().unsubOnKeyboard();

        for (const unsubscribe of this.subscriptions) unsubscribe();

        this.canvas.style.cursor = "";
        this.tools.destroy();
        this.guides.destroy();
        this.notice.destroy();
        this.cursor.destroy();
        this.input.destroy();
        this.controls.destroy();
        this.board?.destroy();
        this.renderer.destroy();
    }
}
