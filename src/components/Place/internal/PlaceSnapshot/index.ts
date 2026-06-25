import { Container, Point, type DestroyOptions } from "pixi.js";
import { useSnapshotStore, type SnapshotState } from "@stores";
import type { Viewport } from "pixi-viewport";
import { SnapshotCorner } from "./SnapshotCorner";
import { Snapshot } from "./Snapshot";
import { SnapshotShadow } from "./SnapshotShadow";
import { bus } from "@utils/events";
import { KeyEventType, type PlaceKeyEvent } from "@utils";

export enum Boundary {
    LeftTop = 1,
    RightTop,
    LeftBottom,
    RightBottom,
    Left,
    Right,
    Top,
    Bottom
}

export class PlaceSnapshot extends Container {
    leftTopCorner = new SnapshotCorner(1);
    rightTopCorner = new SnapshotCorner(1);
    leftBottomCorner = new SnapshotCorner(1);
    rightBottomCorner = new SnapshotCorner(1);
    shadow: SnapshotShadow;

    snapshot: Snapshot;

    constructor(viewport: Viewport) {
        super();

        this.shadow = new SnapshotShadow(viewport);

        this.snapshot = new Snapshot(viewport);

        this.addChild(this.shadow);
        this.addChild(this.snapshot);
        this.addChild(this.leftTopCorner);
        this.addChild(this.rightTopCorner);
        this.addChild(this.leftBottomCorner);
        this.addChild(this.rightBottomCorner);

        const update = (state: SnapshotState) => {
            this.visible =
                state.currentStep === "capturing" ||
                state.currentStep === "first_capture";
        };
        update(useSnapshotStore.getState());
        useSnapshotStore.subscribe(update);
        bus.on("place:key_down", this.keyboardEvent);
    }

    keyboardEvent = ({ key }: PlaceKeyEvent) => {
        if (key === KeyEventType.TOGGLE_SNAPSHOT) {
            useSnapshotStore.getState().uiToggle();
        }
    };

    destroy(_?: DestroyOptions): void {
        bus.off("place:key_down", this.keyboardEvent);
    }

    followCorners() {
        this.leftTopCorner.position = new Point(
            this.snapshot.x + 0.5,
            this.snapshot.y + 0.5
        );
        this.rightTopCorner.position = new Point(
            this.snapshot.x + this.snapshot.width - 0.5,
            this.snapshot.y + 0.5
        );
        this.leftBottomCorner.position = new Point(
            this.snapshot.x + 0.5,
            this.snapshot.y + this.snapshot.height - 0.5
        );
        this.rightBottomCorner.position = new Point(
            this.snapshot.x + this.snapshot.width - 0.5,
            this.snapshot.y + this.snapshot.height - 0.5
        );
    }
}
