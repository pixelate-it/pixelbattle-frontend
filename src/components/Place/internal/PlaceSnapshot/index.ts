import { Container, Point, type DestroyOptions } from "pixi.js";
import { useSnapshotStore, type SnapshotState } from "@stores";
import type { Viewport } from "pixi-viewport";
import { SnapshotCorner } from "./SnapshotCorner";
import { Snapshot } from "./Snapshot";
import { SnapshotShadow } from "./SnapshotShadow";
import { bus } from "@utils/events";
import { KeyEventType, type PlaceKeyEvent } from "@utils";
import { config } from "@config";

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
    /* config.snapshot.cornerSize, not a bare 1: it's bigger on a touch
     * device so the marker is still findable under a fingertip, and a
     * hardcoded size here drew the same tiny desktop marker everywhere. */
    leftTopCorner = new SnapshotCorner(config.snapshot.cornerSize);
    rightTopCorner = new SnapshotCorner(config.snapshot.cornerSize);
    leftBottomCorner = new SnapshotCorner(config.snapshot.cornerSize);
    rightBottomCorner = new SnapshotCorner(config.snapshot.cornerSize);
    shadow: SnapshotShadow;

    snapshot: Snapshot;

    private unsubscribe: (() => void) | null = null;

    constructor(viewport: Viewport) {
        super();

        this.shadow = new SnapshotShadow();

        this.snapshot = new Snapshot(viewport);

        this.addChild(this.shadow);
        this.addChild(this.snapshot);

        const corners = [
            this.leftBottomCorner,
            this.leftTopCorner,
            this.rightBottomCorner,
            this.rightTopCorner
        ];
        corners.forEach((v) => this.addChild(v));

        const update = (state: SnapshotState) => {
            this.visible =
                state.currentStep === "capturing" ||
                state.currentStep === "first_capture";
            if (state.currentStep === "first_capture") {
                corners.forEach((v) => (v.visible = false));
            } else {
                corners.forEach((v) => (v.visible = true));
            }
        };
        update(useSnapshotStore.getState());
        this.unsubscribe = useSnapshotStore.subscribe(update);
        bus.on("place:key_down", this.keyboardEvent);
    }

    keyboardEvent = ({ key }: PlaceKeyEvent) => {
        if (key === KeyEventType.TOGGLE_SNAPSHOT) {
            useSnapshotStore.getState().uiToggle();
        }
        if (key === KeyEventType.DISABLE_SNAPSHOT) {
            useSnapshotStore.getState().setStep("disabled");
        }
    };

    destroy(options?: DestroyOptions): void {
        bus.off("place:key_down", this.keyboardEvent);

        this.unsubscribe?.();
        this.unsubscribe = null;

        // Same as PlaceOverlays: omitting super.destroy() left this container
        // and its corners alive, and now halts the parent's recursion here.
        super.destroy(options);
    }

    followCorners() {
        this.leftTopCorner.position = new Point(
            this.snapshot.x,
            this.snapshot.y
        );
        this.rightTopCorner.position = new Point(
            this.snapshot.x + this.snapshot.width,
            this.snapshot.y
        );
        this.leftBottomCorner.position = new Point(
            this.snapshot.x,
            this.snapshot.y + this.snapshot.height
        );
        this.rightBottomCorner.position = new Point(
            this.snapshot.x + this.snapshot.width,
            this.snapshot.y + this.snapshot.height
        );
    }
}
