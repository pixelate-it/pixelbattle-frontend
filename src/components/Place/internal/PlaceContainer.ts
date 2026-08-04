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
    useNotificationsStore,
    usePlaceStore,
    useCooldownStore,
    useSnapshotStore,
    useOverlayStore,
} from "@stores";
import {
    ClientNotificationMap,
    KeyEventType,
    type PlaceKeyEvent,
} from "@utils";
import { PlacePointer } from "./PlacePointer";
import { PlaceView } from "./PlaceView";
import { PlaceSnapshot } from "./PlaceSnapshot/index";
import { PlaceOverlays } from "./PlaceOverlays";
import { PlaceHeatmap } from "./PlaceHeatmap";
import { PlaceNotice } from "./PlaceNotice";
import { config } from "@config";
import { PlaceLongPress } from "./PlaceLongPress";
import { PixelInfoTracker } from "./PixelInfoTracker";
import { pickColorAt } from "./pickColorAt";
import { placePixel, type Reason } from "./PlacePixelPlacer";
import { applyColorPick } from "./PlaceColorPicker";
import { openProfilePicker } from "./PlaceProfilePicker";
import { bus } from "@utils/events";

export class PlaceContainer extends Container {
    private pointer = new PlacePointer();
    private place: PlaceView;
    private overlay: PlaceOverlays;
    private heatmap = new PlaceHeatmap(config.time.update.heatmap);
    private notice: PlaceNotice;
    public snapshot: PlaceSnapshot;

    private longPressPicker: PlaceLongPress;
    private pixelInfoTracker: PixelInfoTracker;
    /** The last pixel the cursor was over; null only before it ever has been. */
    private hovered: Point | null = null;

    constructor(
        private viewport: Viewport,
        private canvasRef: RefObject<HTMLCanvasElement>,
    ) {
        super();
        this.place = new PlaceView(canvasRef);
        this.snapshot = new PlaceSnapshot(viewport);
        this.overlay = new PlaceOverlays(viewport);
        this.notice = new PlaceNotice();
        this.longPressPicker = new PlaceLongPress(viewport, this, (point) =>
            applyColorPick(this.pointer, pickColorAt(point)),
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

        // `>=`: `size.x` is one past the last column, so the old bound let a
        // click on the far edge through to a pixel id nothing can address.
        const isOutsideOfCanvas =
            placePoint.x < 0 ||
            placePoint.x >= image.size.x ||
            placePoint.y < 0 ||
            placePoint.y >= image.size.y;
        if (isOutsideOfCanvas) return;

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
                applyColorPick(this.pointer, color);
                return;
            }
            this.onWillPlace(placePoint);
            return;
        }

        if (ev.button === 2) {
            applyColorPick(this.pointer, color);
        }
    }

    private onKeyDown = ({ key }: PlaceKeyEvent) => {
        /* The pixel the mouse is over, as the canvas last reported it - not
         * `pointer.position`, which is where the cursor *sprite* has got to.
         * Under the smooth cursor that is still travelling towards the pixel,
         * and during a refusal shake it is a jittered offset from it, so a
         * keybind pressed at the wrong moment acted on a neighbour. */
        const position = this.hovered;
        if (!position) return;

        if (key === KeyEventType.COLOR_PICK) {
            applyColorPick(this.pointer, pickColorAt(position));
        }
        if (key === KeyEventType.PROFILE_PICK) {
            openProfilePicker(position);
        }
        if (key === KeyEventType.PUT_PIXEL) {
            this.onWillPlace(position);
        }
    };

    public setup() {
        this.on("cant-place", this.onCantPlace.bind(this));

        this.viewport.on("drag-start", this.onDragStart.bind(this));
        this.viewport.on("drag-end", this.onDragEnd.bind(this));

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

        this.notice.destroy();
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
        // if (ProfileManager.isMod.value) {
        //     return
        // };
        useCooldownStore.getState().start();
    }

    public onHover(point: Point) {
        this.hovered = point;
        this.pixelInfoTracker.onHover(point);
    }

    public onOut() {
        /* "out" now means the pointer is over the canvas element and off the
         * world - the background around it - and nothing else. Crossing a
         * panel or the palette does not reach here at all (see PlaceView), so
         * the last pixel still stands for those and a keybind pressed while
         * reaching for a colour keeps working.
         *
         * This case has to clear it, though. Held, it was a pixel the player
         * could not see themselves pointing at, and the place keybind
         * cheerfully painted it: the cursor was out in the grey, no pixel
         * appeared anywhere they were looking, and the cooldown started
         * anyway. */
        this.hovered = null;
        this.pixelInfoTracker.onOut();
    }
}
