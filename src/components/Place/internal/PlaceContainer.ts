import { requestPlaceFrame } from "@utils/placeFrame";
import { Viewport } from "pixi-viewport";
import type { DragEvent } from "pixi-viewport/dist/types";
import {
    Container,
    Point,
    FederatedPointerEvent,
    type DestroyOptions,
} from "pixi.js";
import { type RefObject } from "preact";
import {
    usePickerStore,
    useSettingsStore,
    usePaletteStore,
    useModesStore,
    useGridStore,
    useNoticeStore,
    useLocaleStore,
    useNotificationsStore,
    usePlaceStore,
    useCooldownStore,
    useSnapshotStore,
    useOverlayStore,
    useHeatmapStore,
    useModalStore,
    displayedCorner,
} from "@stores";
import {
    ClientNotificationMap,
    KeyEventType,
    copyPixelLink,
    toRender,
    type PlaceKeyEvent,
} from "@utils";
import { PlacePointer } from "./PlacePointer";
import { PlaceView } from "./PlaceView";
import { PlaceSnapshot } from "./PlaceSnapshot/index";
import { PlaceOverlays } from "./PlaceOverlays";
import { PlaceHeatmap } from "./PlaceHeatmap";
import { PlaceTerritories } from "./PlaceTerritories";
import { PlaceGrid } from "./PlaceGrid";
import { PlaceFrame } from "./PlaceFrame";
import { PlaceNotice } from "./PlaceNotice";
import { config } from "@config";
import { PlaceLongPress } from "./PlaceLongPress";
import { PixelInfoTracker } from "./PixelInfoTracker";
import { pickColorAt } from "./pickColorAt";
import { placePixel, type Reason } from "./PlacePixelPlacer";
import { applyColorPick } from "./PlaceColorPicker";
import { openProfilePicker } from "./PlaceProfilePicker";
import { isOutsideCanvas } from "./canvasBounds";
import { bus } from "@utils/events";

export class PlaceContainer extends Container {
    private readonly subscriptions = [
        useSettingsStore.subscribe((state, prev) => {
            if (state.cursorMode !== prev.cursorMode) requestPlaceFrame();
        }),
        usePaletteStore.subscribe((state, prev) => {
            if (state.selected !== prev.selected) requestPlaceFrame();
        }),
        useModesStore.subscribe(requestPlaceFrame),
        useGridStore.subscribe(requestPlaceFrame),
        useNoticeStore.subscribe(requestPlaceFrame),
        useLocaleStore.subscribe(requestPlaceFrame),
        useOverlayStore.subscribe(requestPlaceFrame),
        useSnapshotStore.subscribe(requestPlaceFrame),
    ];

    public advance(deltaTime: number) {
        this.grid.sync();
        const moving = this.pointer.advance(deltaTime);

        // Corner handles pulse only while the selection is editable.
        return (
            moving || useSnapshotStore.getState().currentStep === "capturing"
        );
    }

    public refreshDensity() {
        this.notice.redraw();
    }

    private pointer = new PlacePointer();
    private place: PlaceView;
    private overlay: PlaceOverlays;
    private heatmap = new PlaceHeatmap(config.time.update.heatmap);
    private territories = new PlaceTerritories();
    private grid: PlaceGrid;
    private frame = new PlaceFrame();
    private notice: PlaceNotice;
    public snapshot: PlaceSnapshot;

    private longPressPicker: PlaceLongPress;
    private pixelInfoTracker: PixelInfoTracker;
    /** The last pixel the cursor was over; null only before it ever has been. */
    private hovered: Point | null = null;

    // Bound once so destroy() can hand the same reference to viewport.off() -
    // `.bind(this)` at the listen site (as setup() used to) makes a new
    // function every call, which off() can never match against later.
    // Currently masked: the viewport's own destroy() clears every listener
    // on it regardless, but that stops being true the moment this container
    // is ever rebuilt against a viewport that outlives it.
    private readonly boundDragStart = this.onDragStart.bind(this);
    private readonly boundDragEnd = this.onDragEnd.bind(this);

    constructor(
        private viewport: Viewport,
        private canvasRef: RefObject<HTMLCanvasElement | null>,
    ) {
        super();
        this.place = new PlaceView(canvasRef);
        this.snapshot = new PlaceSnapshot(viewport);
        this.overlay = new PlaceOverlays(viewport);
        this.grid = new PlaceGrid(viewport);
        this.notice = new PlaceNotice(viewport);
        this.longPressPicker = new PlaceLongPress(viewport, this, (point) =>
            applyColorPick(pickColorAt(point)),
        );
        this.pixelInfoTracker = new PixelInfoTracker(this.pointer);
        this.setup();
    }

    public onClick(event: DragEvent) {
        if (this.longPressPicker.triggered) {
            this.longPressPicker.consumeTriggered();
            return;
        }

        const ev = event.event as FederatedPointerEvent;
        const position = ev.getLocalPosition(this);
        const placePoint = new Point(
            Math.floor(position.x),
            Math.floor(position.y),
        );
        const image = usePlaceStore.getState().image!;

        if (isOutsideCanvas(placePoint, image.size)) return;

        const color = pickColorAt(placePoint);
        const picker = usePickerStore.getState();
        const overlay = useOverlayStore.getState();
        const snapshotStep = useSnapshotStore.getState().currentStep;

        if (snapshotStep === "first_capture" || snapshotStep === "capturing")
            return;

        if (overlay.draggingMode) return;

        if (ev.button === 0) {
            if (picker.isEnabled.profile) {
                openProfilePicker(placePoint);
                return;
            }

            if (picker.isEnabled.color) {
                applyColorPick(color);
                return;
            }
            this.onWillPlace(placePoint);
            return;
        }

        if (ev.button === 2) {
            applyColorPick(color);
        }
    }

    private onKeyDown = ({ key }: PlaceKeyEvent) => {
        /* Ahead of the hover check, because none of these act on a pixel.
         * Behind it they would only have worked with the cursor over the
         * canvas, which is not a rule anybody would guess from a keybind that
         * toggles a whole overlay. */
        if (key === KeyEventType.TOGGLE_HEATMAP) {
            useHeatmapStore.getState().toggle();
            return;
        }
        if (key === KeyEventType.NEXT_OVERLAY) {
            useOverlayStore.getState().cycleImage();
            return;
        }
        if (key === KeyEventType.TOGGLE_OVERLAY_VISIBLE) {
            useOverlayStore.getState().toggleVisible();
            return;
        }
        if (key === KeyEventType.CENTER_ON_OVERLAY) {
            this.centerOnOverlay();
            return;
        }

        /* The pixel the mouse is over, as the canvas last reported it - not
         * `pointer.position`, which is where the cursor *sprite* has got to.
         * Under the smooth cursor that is still travelling towards the pixel,
         * and during a refusal shake it is a jittered offset from it, so a
         * keybind pressed at the wrong moment acted on a neighbour. */
        const position = this.hovered;
        if (!position) return;

        /* A modal opened over the canvas without the cursor ever moving off
         * whatever it last hovered leaves `hovered` pointing at a pixel the
         * player can no longer see or mean to act on - nothing clears it but
         * a pointer event, and a stationary mouse never sends one. Without
         * this, every one of these still fired straight through the modal:
         * placing a pixel, taking its color, and - reachable through
         * PROFILE_PICK - opening a second profile on top of the one already
         * showing. */
        if (useModalStore.getState().modal !== null) return;

        if (key === KeyEventType.COPY_LINK) {
            void copyPixelLink(position, displayedCorner());
        }
        if (key === KeyEventType.COLOR_PICK) {
            applyColorPick(pickColorAt(position));
        }
        if (key === KeyEventType.PROFILE_PICK) {
            openProfilePicker(position);
        }
        if (key === KeyEventType.PUT_PIXEL) {
            this.onWillPlace(position);
        }
    };

    /**
     * Puts the camera on the middle of the stencil being worked on.
     *
     * A stencil is placed once and then referred to for days, and finding it
     * again after panning away is a hunt across a canvas where it may not even
     * be visible - the view mode could be Nothing, or it could be behind the
     * artwork it is a plan for.
     *
     * The stored position is a pixel coordinate, so it has to be converted:
     * after an expansion the same offset into the image names a different
     * pixel, and the camera would go to where the stencil used to be.
     */
    private centerOnOverlay() {
        const { overlays, current } = useOverlayStore.getState();
        const overlay = overlays[current];
        if (!overlay) return;

        const local = toRender(overlay.position, displayedCorner());

        this.viewport.moveCenter(
            local.x + overlay.image.size.x / 2,
            local.y + overlay.image.size.y / 2,
        );

        /* pixi-viewport raises "moved" from its input plugins and not from
         * `moveCenter`, so a camera moved by code goes unnoticed by everything
         * watching it - including the writer that keeps the address bar
         * pointed at what is on screen. Without this the URL, and so the next
         * link copied or shared, still names wherever the player was before
         * they pressed the key. */
        this.viewport.emit("moved", {
            viewport: this.viewport,
            type: "animate",
        });
    }

    public setup() {
        this.on("cant-place", this.onCantPlace.bind(this));

        this.viewport.on("drag-start", this.boundDragStart);
        this.viewport.on("drag-end", this.boundDragEnd);

        this.place.on("place", this.onPlace.bind(this));
        this.place.on("hover", this.onHover.bind(this));
        this.place.on("out", this.onOut.bind(this));

        bus.on("place:key_down", this.onKeyDown);

        // notice.closedSprite goes in before `place` so the pixel canvas
        // (opaque across its whole world-space area) paints over the
        // part of the tab tucked behind its edge, while
        // notice.openContainer stays on top with everything else.
        this.addChild(this.notice.closedSprite);
        this.addChild(this.place);
        /* Above the canvas but below the stencils and the pointer - it is a
         * reading of the canvas, not something you draw against. */
        this.addChild(this.heatmap);
        /* Above the heatmap, which replaces the canvas, so the sectors still
         * read over either; below the grid so a cell stays outlined inside a
         * tinted sector. */
        this.addChild(this.territories);
        /* Above the heatmap so the grid still reads over it, below the
         * stencils for the same reason as heatmap/frame - a reading of the
         * canvas, not something drawn against. */
        this.addChild(this.grid);
        /* Above the canvas and below the stencils: it is a boundary drawn
         * around the artwork, not something anybody draws against. */
        this.addChild(this.frame);
        this.addChild(this.overlay);
        this.addChild(this.snapshot);
        this.addChild(this.pointer);
        this.addChild(this.notice.openContainer);
    }

    /**
     * Pixi's own teardown reaches the children in the display list, and nothing
     * else. These three are plain objects rather than Containers - PlaceNotice
     * holds the store subscriptions its sprites' cleanup does not, and the
     * other two hold a pending timer and a pending debounce - so they have to
     * be released by hand, as does the bus listener setup() registers.
     */
    public override destroy(options?: DestroyOptions) {
        bus.off("place:key_down", this.onKeyDown);
        this.viewport.off("drag-start", this.boundDragStart);
        this.viewport.off("drag-end", this.boundDragEnd);

        for (const unsubscribe of this.subscriptions) unsubscribe();
        this.notice.destroy();
        this.frame.destroy();
        this.grid.destroy();
        this.longPressPicker.destroy();
        this.pixelInfoTracker.destroy();

        super.destroy(options);
    }

    public onDragStart(_event: DragEvent) {
        if (this.canvasRef.current)
            this.canvasRef.current.style.cursor = "grabbing";
    }

    public onDragEnd(_event: DragEvent) {
        if (this.canvasRef.current)
            this.canvasRef.current.style.cursor = "crosshair";

        this.cursor = "default";
    }

    public onCantPlace({ reason }: { reason: Reason }) {
        useNotificationsStore.getState().addNotification({
            ...ClientNotificationMap[reason],
            type: "error",
        });

        this.pointer.startShake();
    }

    public onWillPlace(point: Point) {
        const reason = placePixel(this.place, point);
        if (reason) this.emit("cant-place", { reason });
    }

    public onPlace(point: Point) {
        this.pointer.hover(point);
        useCooldownStore.getState().start();
    }

    public onHover(point: Point) {
        this.hovered = point;
        this.pixelInfoTracker.onHover(point);
    }

    public onOut() {
        /* "out" is the pointer no longer being on a pixel of the canvas: out
         * in the grey around the world, or over one of the panels drawn on top
         * of it (see PlaceView).
         *
         * Either way the hover is cleared rather than held on the last pixel.
         * Held, it was a pixel the player could not see themselves pointing
         * at, and the place keybind cheerfully painted it: nothing appeared
         * anywhere they were looking, and the cooldown started anyway. */
        this.hovered = null;
        this.pixelInfoTracker.onOut();
    }
}
