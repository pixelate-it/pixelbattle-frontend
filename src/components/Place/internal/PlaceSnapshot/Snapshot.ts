import { useSnapshotStore, usePlaceStore, type SnapshotState } from "@stores";
import { Viewport } from "pixi-viewport";
import {
    Sprite,
    Point,
    Texture,
    FederatedPointerEvent,
    type DestroyOptions,
    type PointData,
    type Size
} from "pixi.js";
import { Boundary, PlaceSnapshot } from ".";
import { applyViewportLock } from "../viewportLock";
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

        this.onRender = () => {
            if (this.parent) (this.parent! as PlaceSnapshot).followCorners();
        };
    }

    /**
     * The store outlives the canvas, so a subscription left behind holds this
     * sprite - and everything it closes over - for the life of the page, and
     * goes on writing to a destroyed one on every snapshot state change.
     */
    public override destroy(options?: DestroyOptions) {
        this.unsubscribe?.();
        this.unsubscribe = null;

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
        this.viewport.plugins.pause("drag");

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
        position: Point,
        size: Size
    ): [Point, Size] {
        const parentPos = ev.getLocalPosition(this.parent!);

        const xdiff = parentPos.x - this.startPosCM.x;
        const ydiff = parentPos.y - this.startPosCM.y;

        if (xdiff > 0) {
            position.x = Math.round(this.startPosCM.x);
            size.width = Math.round(xdiff);
        } else {
            size.width = -Math.round(xdiff);
            position.x = Math.round(this.startPosCM.x) - size.width;
        }

        if (ydiff > 0) {
            position.y = Math.round(this.startPosCM.y);
            size.height = Math.round(ydiff);
        } else {
            size.height = -Math.round(ydiff);
            position.y = Math.round(this.startPosCM.y) - size.height;
        }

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
        // Not resume("drag"): that also releases the canvas lock, if it is on.
        applyViewportLock(this.viewport);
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
                height: 0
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
                    firstCapturing.size
                );

                setCapturingPos(pos);
                setCapturingSize(size);
            }

            return;
        }

        if (this.boundary) {
            const dx = parentPos.x - this.startPos.x;
            const dy = parentPos.y - this.startPos.y;

            switch (this.boundary) {
                case Boundary.RightBottom:
                    this.width = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(dx, size.x - this.startPos.x)
                        )
                    );
                    this.height = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(dy, size.y - this.startPos.y)
                        )
                    );
                    break;

                case Boundary.RightTop:
                    this.width = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(dx, size.x - this.startPos.x)
                        )
                    );
                    this.height = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(
                                this.startSize.y - dy,
                                this.startPos.y + this.startSize.y
                            )
                        )
                    );
                    this.y = Math.round(
                        Math.min(
                            this.startPos.y +
                                this.startSize.y -
                                this.minSide,
                            this.startPos.y + dy
                        )
                    );
                    break;

                case Boundary.LeftBottom:
                    this.width = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(
                                this.startSize.x - dx,
                                this.startPos.x + this.startSize.x
                            )
                        )
                    );
                    this.height = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(dy, size.y - this.startPos.y)
                        )
                    );

                    if (parentPos.x >= 0)
                        this.x = Math.round(
                            Math.min(
                                this.startPos.x +
                                    this.startSize.x -
                                    this.minSide,
                                this.startPos.x + dx
                            )
                        );
                    break;

                case Boundary.LeftTop:
                    this.width = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(
                                this.startSize.x - dx,
                                this.startPos.x + this.startSize.x
                            )
                        )
                    );

                    this.height = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(
                                this.startSize.y - dy,
                                this.startPos.y + this.startSize.y
                            )
                        )
                    );

                    if (parentPos.y >= 0)
                        this.y = Math.round(
                            Math.min(
                                this.startPos.y +
                                    this.startSize.y -
                                    this.minSide,
                                this.startPos.y + dy
                            )
                        );

                    if (parentPos.x >= 0)
                        this.x = Math.round(
                            Math.min(
                                this.startPos.x +
                                    this.startSize.x -
                                    this.minSide,
                                this.startPos.x + dx
                            )
                        );
                    break;

                case Boundary.Bottom:
                    this.height = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(dy, size.y - this.startPos.y)
                        )
                    );

                    break;

                case Boundary.Top:
                    this.height = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(
                                this.startSize.y - dy,
                                this.startPos.y + this.startSize.y
                            )
                        )
                    );

                    if (parentPos.y >= 0)
                        this.y = Math.round(
                            Math.min(
                                this.startPos.y +
                                    this.startSize.y -
                                    this.minSide,
                                this.startPos.y + dy
                            )
                        );
                    break;

                case Boundary.Left:
                    this.width = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(
                                this.startSize.x - dx,
                                this.startPos.x + this.startSize.x
                            )
                        )
                    );

                    if (parentPos.x >= 0)
                        this.x = Math.round(
                            Math.min(
                                this.startPos.x +
                                    this.startSize.x -
                                    this.minSide,
                                this.startPos.x + dx
                            )
                        );
                    break;

                case Boundary.Right:
                    this.width = Math.round(
                        Math.max(
                            this.minSide,
                            Math.min(dx, size.x - this.startPos.x)
                        )
                    );
            }

            useSnapshotStore.getState().setSelectionSize(this.getSize());

            return;
        }

        if (this.dragging) {
            const newX = Math.min(
                Math.max(0, Math.round(parentPos.x - this.dragOffset.x)),
                size.x - this.width
            );
            const newY = Math.min(
                Math.max(0, Math.round(parentPos.y - this.dragOffset.y)),
                size.y - this.height
            );

            this.position.set(newX, newY);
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
