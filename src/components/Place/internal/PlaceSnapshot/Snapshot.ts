import type { Point as Position } from "@classes/Point";
import { useSnapshotStore, usePlaceStore, type SnapshotState } from "@stores";
import { Viewport } from "pixi-viewport";
import {
    Sprite,
    Point,
    Texture,
    FederatedPointerEvent,
    type DestroyOptions,
    type PointData,
    type Size,
} from "pixi.js";
import { Boundary, PlaceSnapshot } from ".";
import { startDragGesture, endDragGesture } from "../viewportLock";
import { bus } from "@utils/events";
import { config } from "@config";
import { clamp } from "es-toolkit";

/**
 * Pulls a selection onto the canvas and gives it an area.
 *
 * A drag that stays within one row of pixels ends with a side of zero, and
 * nothing downstream treats that as the mistake it is: the render allocates a
 * `width * scale` by `height * scale` canvas, so one zero side is a canvas with
 * no area, and what the user gets for their snapshot is nothing at all.
 * Dragging along a single row is a reasonable thing to want, so the flat side
 * is grown to the one pixel the user was pointing at rather than the whole
 * selection being thrown away.
 */
function fitToPlace(position: PointData, size: Size, place: PointData): void {
    size.width = clamp(size.width, 1, place.x);
    size.height = clamp(size.height, 1, place.y);
    position.x = clamp(position.x, 0, place.x - size.width);
    position.y = clamp(position.y, 0, place.y - size.height);
}

/**
 * The box a tap gets, when there is no drag to take a rectangle from.
 *
 * Something to grab and resize, rather than the single pixel under the finger.
 */
const TAP_SIZE = 10;

export class Snapshot extends Sprite {
    private dragging = false;
    private dragOffset = new Point();
    private viewport: Viewport;
    /* The smallest side a selection may have. Was `cornerSize * 2`, which tied
     * it to how fat the corner markers are drawn - and those are bigger under a
     * finger, so the same gesture bottomed out at 2x2 on a desktop and 6x6 on a
     * phone. */
    private minSide = config.snapshot.minSize;
    private boundary: Boundary | undefined;
    private startPos = new Point();
    private startSize = new Point();
    private isCaptureMode = false;
    private startPosCM = new Point();
    private firstClick = false;
    private unsubscribe: (() => void) | null = null;

    constructor(viewport: Viewport) {
        super(Texture.WHITE);
        this.viewport = viewport;
        this.interactive = true;
        this.cursor = "move";

        this.width = 20;
        this.height = 20;
        this.texture = Texture.WHITE;
        this.visible = false;
        this.alpha = 0;
        this.tint = 0x000000;

        this.on("pointerdown", this.onDragStart, this);
        this.on("pointerup", this.onDragEnd, this);
        this.on("pointerupoutside", this.onDragEnd, this);
        // The OS can end a touch drag without a pointerup ever reaching us
        // (an incoming call, an edge-swipe back gesture) - without this the
        // canvas' drag plugin stayed paused (see onDragStart) for good,
        // since nothing was left to release it.
        this.on("pointercancel", this.onDragEnd, this);
        this.on("globalpointermove", this.onPointerMove, this);

        const update = (state: SnapshotState) => {
            this.visible = false;
            this.isCaptureMode = false;
            if (state.currentStep === "first_capture") {
                const placeSize = usePlaceStore.getState().image!.size;

                this.position = state.firstCapturing.pos;
                this.setSize({ width: placeSize.x, height: placeSize.y });
                this.isCaptureMode = true;
                this.visible = true;
                //this.startPosCM = new Point(this.position.x, this.position.y);
            } else if (state.currentStep === "capturing") {
                //this.position = state.selection.pos;
                //this.setSize(state.selection.size);
                this.firstClick = false;
                this.visible = true;
            }
        };
        this.unsubscribe = useSnapshotStore.subscribe(update);
        update(useSnapshotStore.getState());

        bus.on("place:shift", this.onShift);

        this.onRender = () => {
            if (this.parent) (this.parent! as PlaceSnapshot).followCorners();
        };
    }

    /**
     * Follows the canvas moving around the artwork.
     *
     * The selection is held in render coordinates and converted through the
     * corner only when it is exported (`toFile`/`toAvatar`/`toFill`), so an
     * expansion that shifts the corner leaves it naming a different piece of
     * the canvas than the one it was drawn over. On screen it detaches from
     * the artwork, because `PlaceApp.onShift` moves the camera to keep that
     * artwork still; on export it crops - or, through `toFill`, *paints* - the
     * wrong rectangle. A render position stays on its artwork by taking the
     * same delta the camera does.
     */
    private readonly onShift = ({ x, y }: { x: number; y: number }) => {
        const snapshot = useSnapshotStore.getState();

        if (snapshot.currentStep === "disabled") return;

        /* The anchors a drag in progress measures from. They are render
         * positions like the rest, and the pointer they are compared with
         * moves with the camera - left behind, a resize or a first capture
         * under way when the shift landed grew or shrank by the shift, and
         * the rectangle committed on release was not the one on screen. */
        this.startPos.set(this.startPos.x + x, this.startPos.y + y);
        this.startPosCM.set(this.startPosCM.x + x, this.startPosCM.y + y);

        if (snapshot.currentStep === "first_capture") {
            /* The sprite reads this one back out of the store, so moving the
             * store is the whole of it. */
            const { pos } = snapshot.firstCapturing;
            snapshot.setCapturingPos(new Point(pos.x + x, pos.y + y));

            return;
        }

        /* Capturing and saving both: the sprite is what holds the selection
         * once it has been dragged out, and the store is its mirror. */
        this.position.set(this.x + x, this.y + y);
        snapshot.setSelectionPos(new Point(this.x, this.y));
    };

    /**
     * The store outlives the canvas, so a subscription left behind holds this
     * sprite - and everything it closes over - for the life of the page, and
     * goes on writing to a destroyed one on every snapshot state change.
     */
    public override destroy(options?: DestroyOptions) {
        bus.off("place:shift", this.onShift);

        this.unsubscribe?.();
        this.unsubscribe = null;

        /* A selection torn down mid-drag takes the canvas' drag plugin with
         * it: no pointerup/pointerupoutside/pointercancel reaches a display
         * object that is already gone, so onDragEnd never runs and nothing
         * releases the hold. `dragGestures` is module state that outlives the
         * viewport, so the next canvas built reads it as a gesture still in
         * progress and comes up unable to pan, with the lock button off and
         * nothing on screen to explain it. PlaceOverlay releases its own hold
         * on destroy for the same reason. */
        if (this.dragging) {
            this.dragging = false;
            endDragGesture(this.viewport);
        }

        super.destroy(options);
    }

    /**
     * How wide the resize grip along each edge is, in world units.
     *
     * `cornerSize` is a world constant - one canvas pixel on a desktop - so
     * zoomed out it is a strip thinner than a screen pixel and the edges
     * cannot be caught at all, while zoomed in it is a fiftieth of what the
     * cursor sees. A fixed distance on screen, converted back to world units
     * at the current zoom, behaves the same at every zoom; capped at a third
     * of the box so a small selection keeps a middle to drag it by.
     */
    private get grabSize() {
        const world = config.snapshot.grabSize / this.viewport.scale.x;

        return Math.min(world, this.width / 3, this.height / 3);
    }
    private onDragStart(ev: FederatedPointerEvent) {
        const pos = ev.getLocalPosition(this.parent!);
        this.dragging = true;
        this.dragOffset.set(pos.x - this.x, pos.y - this.y);
        startDragGesture(this.viewport);

        this.startPos = new Point(this.x, this.y);
        this.startSize = new Point(this.width, this.height);
        this.boundary = this.updateAndGetCorner(ev);
        if (this.isCaptureMode) {
            const snapshot = useSnapshotStore.getState();
            this.startPosCM.set(pos.x, pos.y);
            snapshot.setCapturingPos(pos);
            this.firstClick = true;
        }
        ev.stopPropagation();
    }

    private moveFirstCapture(
        ev: FederatedPointerEvent,
        position: Position,
        size: Size,
    ): [Position, Size] {
        const parentPos = ev.getLocalPosition(this.parent!);

        /* Both corners are rounded to a pixel *before* the rectangle between
         * them is built, rather than rounding a width/height computed from
         * the raw floats. Rounding a difference is not the same as
         * differencing two roundings - anchoring on `round(start)` and then
         * adding `round(current - start)` picks up an extra pixel on
         * whichever axis the fractional parts happened to carry it,
         * depending on which corner the drag started from. The same two
         * screen points could come out one pixel wider dragged one way than
         * dragged the other, on either axis independently - which is what
         * made the selection look like it depended on drag direction
         * (top-left -> bottom-right landing on a different box than
         * top-right -> bottom-left over the same two points). Rounding each
         * endpoint on its own first and taking min/abs-diff is direction-
         * independent by construction: the same two rounded points always
         * produce the same rectangle, whichever one the drag started at. */
        const startX = Math.round(this.startPosCM.x);
        const startY = Math.round(this.startPosCM.y);
        const currentX = Math.round(parentPos.x);
        const currentY = Math.round(parentPos.y);

        position.x = Math.min(startX, currentX);
        size.width = Math.abs(currentX - startX);
        position.y = Math.min(startY, currentY);
        size.height = Math.abs(currentY - startY);

        const placeSize = usePlaceStore.getState().image!.size;

        if (position.x + size.width > placeSize.x) {
            size.width = placeSize.x - position.x;
        }
        if (position.y + size.height > placeSize.y) {
            size.height = placeSize.y - position.y;
        }

        /* A drag that wanders off the canvas keeps the part that is still on
         * it. Trimming here rather than only where the drag ends is what keeps
         * the rectangle being drawn and the rectangle you get identical. */
        if (position.x < 0) {
            size.width += position.x;
            position.x = 0;
        }
        if (position.y < 0) {
            size.height += position.y;
            position.y = 0;
        }

        fitToPlace(position, size, placeSize);

        return [position, size];
    }

    private onDragEnd(ev: FederatedPointerEvent) {
        this.dragging = false;
        // Not a bare resume("drag"): that would also release the canvas
        // lock, if it is on, and would ignore another gesture that still
        // needs drag paused - see startDragGesture/endDragGesture.
        endDragGesture(this.viewport);
        this.boundary = undefined;
        this.position.x = Math.round(this.x);
        this.position.y = Math.round(this.y);
        this.width = Math.round(this.width);
        this.height = Math.round(this.height);
        const snapshot = useSnapshotStore.getState();

        if (this.isCaptureMode) {
            const placeSize = usePlaceStore.getState().image!.size;

            /* The same arithmetic the preview ran on every move, rather than a
             * second copy of it: the two used to round the far corner
             * differently, so the box you let go of was not always the box you
             * got. */
            const [position, size] = this.moveFirstCapture(ev, new Point(), {
                width: 0,
                height: 0,
            });

            /* A tap, not a drag: neither side came out big enough to be a
             * rectangle anyone meant to draw, so this is the point they were
             * pointing at and it gets the default box around it. */
            if (size.width < this.minSide && size.height < this.minSide) {
                size.width = TAP_SIZE;
                size.height = TAP_SIZE;
                position.x -= TAP_SIZE / 2;
                position.y -= TAP_SIZE / 2;
            } else {
                /* One real side and one flat one is still a selection - a drag
                 * along a single row - so the flat side is grown to the
                 * minimum rather than the drag being thrown away. Without this
                 * the drag-out path honoured any rectangle at all: the zero
                 * side it used to produce was fixed, but a 3x1 still came
                 * through whole, on a control whose resize handles refuse to
                 * go anywhere near that small. */
                size.width = Math.max(size.width, this.minSide);
                size.height = Math.max(size.height, this.minSide);
            }

            fitToPlace(position, size, placeSize);

            this.position.copyFrom(position);
            this.setSize(size);
        }

        /*if (this.width <= 2 || this.height <= 2) {
            useSnapshotStore.setState({
                position: this.position,
                empty: true,
                stage: "closing",
                captureMode: false
            });
        } else*/

        snapshot.setStep("capturing");
        snapshot.setSelectionSize(this.getSize());
        snapshot.setSelectionPos(this.position);
        snapshot.setEmpty(false);
    }

    private onPointerMove(ev: FederatedPointerEvent) {
        const parentPos = ev.getLocalPosition(this.parent!);
        const size = usePlaceStore.getState().image!.size;

        this.updateAndGetCorner(ev);

        if (this.isCaptureMode) {
            if (this.firstClick) {
                const { firstCapturing, setCapturingPos, setCapturingSize } =
                    useSnapshotStore.getState();

                const [pos, size] = this.moveFirstCapture(
                    ev,
                    firstCapturing.pos,
                    firstCapturing.size,
                );

                setCapturingPos(pos);
                setCapturingSize(size);
            }

            return;
        }

        if (this.boundary) {
            const dx = parentPos.x - this.startPos.x;
            const dy = parentPos.y - this.startPos.y;

            /* Worked as four edges, not as a corner each: whichever of them
             * the grip moves is clamped both to the canvas and to minSide, and
             * the other three stay exactly where the drag started.
             *
             * It used to compute width and height directly and place the box
             * afterwards, with the top and left edges guarded by "only while
             * the pointer is still on the canvas" - which is not a bound at
             * all. Dragging the top-right grip past the top edge carried the
             * whole selection off the canvas with it, and the guards elsewhere
             * left an edge frozen mid-drag rather than resting against the
             * border. */
            const right = this.startPos.x + this.startSize.x;
            const bottom = this.startPos.y + this.startSize.y;

            const movesLeft =
                this.boundary === Boundary.Left ||
                this.boundary === Boundary.LeftTop ||
                this.boundary === Boundary.LeftBottom;
            const movesRight =
                this.boundary === Boundary.Right ||
                this.boundary === Boundary.RightTop ||
                this.boundary === Boundary.RightBottom;
            const movesTop =
                this.boundary === Boundary.Top ||
                this.boundary === Boundary.LeftTop ||
                this.boundary === Boundary.RightTop;
            const movesBottom =
                this.boundary === Boundary.Bottom ||
                this.boundary === Boundary.LeftBottom ||
                this.boundary === Boundary.RightBottom;

            let x = this.startPos.x;
            let y = this.startPos.y;
            let width = this.startSize.x;
            let height = this.startSize.y;

            if (movesLeft) {
                x = clamp(this.startPos.x + dx, 0, right - this.minSide);
                width = right - x;
            }

            if (movesRight) {
                width = clamp(dx, this.minSide, size.x - this.startPos.x);
            }

            if (movesTop) {
                y = clamp(this.startPos.y + dy, 0, bottom - this.minSide);
                height = bottom - y;
            }

            if (movesBottom) {
                height = clamp(dy, this.minSide, size.y - this.startPos.y);
            }

            this.x = Math.round(x);
            this.y = Math.round(y);
            this.width = Math.round(width);
            this.height = Math.round(height);

            /* Position too, not only size: a left/top-edge grip moves
             * `this.x`/`this.y` as well as the size, and SnapshotShadow
             * reads only the store (it has no reference to this sprite) on
             * every frame - left unsynced, the dim overlay stayed anchored
             * to wherever the drag started until release, visibly detached
             * from the box actually being drawn. */
            const snapshot = useSnapshotStore.getState();
            snapshot.setSelectionPos(this.position);
            snapshot.setSelectionSize(this.getSize());

            return;
        }

        if (this.dragging) {
            const newX = clamp(
                Math.round(parentPos.x - this.dragOffset.x),
                0,
                size.x - this.width,
            );
            const newY = clamp(
                Math.round(parentPos.y - this.dragOffset.y),
                0,
                size.y - this.height,
            );

            this.position.set(newX, newY);
            /* Same reasoning as the resize branch above: moving the whole
             * selection changes only its position, and that has to reach
             * the store live too or the shadow lags a full drag behind. */
            useSnapshotStore.getState().setSelectionPos(this.position);
            return;
        }
    }

    updateAndGetCorner(ev: FederatedPointerEvent): Boundary | undefined {
        const local = ev.getLocalPosition(this);

        const lx = local.x * this.width;
        const ly = local.y * this.height;

        const grab = this.grabSize;

        const nearLeft = lx <= grab;
        const nearRight = lx >= this.width - grab;
        const nearTop = ly <= grab;
        const nearBottom = ly >= this.height - grab;

        if (nearLeft && nearTop) {
            this.cursor = "nwse-resize";
            return Boundary.LeftTop;
        }
        if (nearRight && nearTop) {
            this.cursor = "nesw-resize";
            return Boundary.RightTop;
        }
        if (nearRight && nearBottom) {
            this.cursor = "nwse-resize";
            return Boundary.RightBottom;
        }
        if (nearLeft && nearBottom) {
            this.cursor = "nesw-resize";
            return Boundary.LeftBottom;
        }

        if (nearLeft) {
            this.cursor = "e-resize";
            return Boundary.Left;
        }
        if (nearRight) {
            this.cursor = "e-resize";
            return Boundary.Right;
        }
        if (nearBottom) {
            this.cursor = "n-resize";
            return Boundary.Bottom;
        }
        if (nearTop) {
            this.cursor = "n-resize";
            return Boundary.Top;
        }

        this.cursor = "move";
    }
}
