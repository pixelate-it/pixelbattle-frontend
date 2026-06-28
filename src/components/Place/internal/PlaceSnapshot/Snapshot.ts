import { useSnapshotStore, usePlaceStore, type SnapshotState } from "@stores";
import { Viewport } from "pixi-viewport";
import {
    Sprite,
    Point,
    Texture,
    FederatedPointerEvent,
    type Size
} from "pixi.js";
import { Boundary, PlaceSnapshot } from ".";
import { config } from "@config";

export class Snapshot extends Sprite {
    private dragging = false;
    private dragOffset = new Point();
    private viewport: Viewport;
    private edgeSize = config.snapshot.cornerSize;
    private boundary: Boundary | undefined;
    private startPos = new Point();
    private startSize = new Point();
    private isCaptureMode = false;
    private startPosCM = new Point();
    private firstClick = false;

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
        useSnapshotStore.subscribe(update);
        update(useSnapshotStore.getState());

        this.onRender = () => {
            if (this.parent) (this.parent! as PlaceSnapshot).followCorners();
        };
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

        const x = this.width - parentPos.x;
        const y = this.height - parentPos.y;

        const xdiff = this.width - this.startPosCM.x - x;
        const ydiff = this.height - this.startPosCM.y - y;

        console.log(xdiff, ydiff);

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

        if (size.width < 0) {
            size.width = Math.abs(size.width);
            position.x -= size.width;
        }
        if (size.height < 0) {
            size.height = Math.abs(size.height);
            position.y -= size.height;
        }
        if (position.x + size.width > placeSize.x) {
            size.width = placeSize.x - position.x;
        }
        if (position.y + size.height > placeSize.y) {
            size.height = placeSize.y - position.y;
        }

        return [position, size];
    }

    private onDragEnd(ev: FederatedPointerEvent) {
        this.dragging = false;
        this.viewport.plugins.resume("drag");
        this.boundary = undefined;
        this.position.x = Math.round(this.x);
        this.position.y = Math.round(this.y);
        this.width = Math.round(this.width);
        this.height = Math.round(this.height);
        const snapshot = useSnapshotStore.getState();

        if (this.isCaptureMode) {
            const parentPos = ev.getLocalPosition(this.parent!);

            const x = this.width - parentPos.x;
            const y = this.height - parentPos.y;

            const xdiff = this.width - this.startPosCM.x - x;
            const ydiff = this.height - this.startPosCM.y - y;

            if (xdiff > 0) {
                this.position.x = Math.round(this.startPosCM.x);
                this.width = Math.round(xdiff);
            } else {
                this.position.x = Math.round(parentPos.x);
                this.width = -Math.round(xdiff);
            }
            if (ydiff > 0) {
                this.position.y = Math.round(this.startPosCM.y);
                this.height = Math.round(ydiff);
            } else {
                this.position.y = Math.round(parentPos.y);
                this.height = -Math.round(ydiff);
            }

            const size = usePlaceStore.getState().image!.size;

            if (this.position.x < 0) {
                this.width += this.position.x;
                this.position.x = 0;
            }

            if (this.position.y < 0) {
                this.height += this.position.y;
                this.position.y = 0;
            }

            if (this.position.x + this.width > size.x)
                this.width = size.x - this.position.x;

            if (this.position.y + this.height > size.y)
                this.height = size.y - this.position.y;

            if (this.width < 0) {
                this.position.x -= this.width;
                this.width = Math.abs(this.width);
            }
            if (this.height < 0) {
                this.position.y -= this.height;
                this.height = Math.abs(this.height);
            }

            if (this.width <= 2 && this.width <= 2) {
                this.width = 10;
                this.height = 10;
                this.position.x =
                    this.position.x - 5 < 0 ? 0 : this.position.x - 5;
                this.position.y =
                    this.position.y - 5 < 0 ? 0 : this.position.y - 5;
                this.position.x -=
                    this.position.x + this.width > size.x
                        ? this.position.x + this.width - size.x
                        : 0;
                this.position.y -=
                    this.position.y + this.height > size.y
                        ? this.position.y + this.height - size.y
                        : 0;
            }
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
                console.log(pos, size, firstCapturing);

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
                            this.edgeSize * 2,
                            Math.min(dx, size.x - this.startPos.x)
                        )
                    );
                    this.height = Math.round(
                        Math.max(
                            this.edgeSize * 2,
                            Math.min(dy, size.y - this.startPos.y)
                        )
                    );
                    break;

                case Boundary.RightTop:
                    this.width = Math.round(
                        Math.max(
                            this.edgeSize * 2,
                            Math.min(dx, size.x - this.startPos.x)
                        )
                    );
                    this.height = Math.round(
                        Math.max(
                            this.edgeSize * 2,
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
                                this.edgeSize * 2,
                            this.startPos.y + dy
                        )
                    );
                    break;

                case Boundary.LeftBottom:
                    this.width = Math.round(
                        Math.max(
                            this.edgeSize * 2,
                            Math.min(
                                this.startSize.x - dx,
                                this.startPos.x + this.startSize.x
                            )
                        )
                    );
                    this.height = Math.round(
                        Math.max(
                            this.edgeSize * 2,
                            Math.min(dy, size.y - this.startPos.y)
                        )
                    );

                    if (parentPos.x >= 0)
                        this.x = Math.round(
                            Math.min(
                                this.startPos.x +
                                    this.startSize.x -
                                    this.edgeSize * 2,
                                this.startPos.x + dx
                            )
                        );
                    break;

                case Boundary.LeftTop:
                    this.width = Math.round(
                        Math.max(
                            this.edgeSize * 2,
                            Math.min(
                                this.startSize.x - dx,
                                this.startPos.x + this.startSize.x
                            )
                        )
                    );

                    this.height = Math.round(
                        Math.max(
                            this.edgeSize * 2,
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
                                    this.edgeSize * 2,
                                this.startPos.y + dy
                            )
                        );

                    if (parentPos.x >= 0)
                        this.x = Math.round(
                            Math.min(
                                this.startPos.x +
                                    this.startSize.x -
                                    this.edgeSize * 2,
                                this.startPos.x + dx
                            )
                        );
                    break;

                case Boundary.Bottom:
                    this.height = Math.round(
                        Math.max(
                            this.edgeSize * 2,
                            Math.min(dy, size.y - this.startPos.y)
                        )
                    );

                    break;

                case Boundary.Top:
                    this.height = Math.round(
                        Math.max(
                            this.edgeSize * 2,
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
                                    this.edgeSize * 2,
                                this.startPos.y + dy
                            )
                        );
                    break;

                case Boundary.Left:
                    this.width = Math.round(
                        Math.max(
                            this.edgeSize * 2,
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
                                    this.edgeSize * 2,
                                this.startPos.x + dx
                            )
                        );
                    break;

                case Boundary.Right:
                    this.width = Math.round(
                        Math.max(
                            this.edgeSize * 2,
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

        const nearLeft = lx <= this.edgeSize;
        const nearRight = lx >= this.width - this.edgeSize;
        const nearTop = ly <= this.edgeSize;
        const nearBottom = ly >= this.height - this.edgeSize;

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
