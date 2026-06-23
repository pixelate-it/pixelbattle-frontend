import { Container, Point, Shader, Sprite, Texture } from "pixi.js";
import { useSnapshotStore, usePlaceStore, type SnapshotStore } from "@stores";
import type { Viewport } from "pixi-viewport";
import { SnapshotFilter } from "./SnapshotFilter";
import { SnapshotCorner } from "./SnapshotCorner";
import { Snapshot } from "./Snapshot";
import { SnapshotShadow } from "./SnapshotShadow";

export enum Corner {
    LeftTop = 1,
    RightTop,
    LeftBottom,
    RightBottom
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

        const update = (state: SnapshotStore) => {
            this.alpha =
                state.stage === "selection" && !state.captureMode ? 0 : 1;
            this.visible = state.stage === "selection";
        };
        update(useSnapshotStore.getState());
        useSnapshotStore.subscribe(update);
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

/*

class SnapshotCorner extends Container {
    border: Sprite;
    background: Sprite;

    constructor(size: number) {
        super();

        this.background = new Sprite(Texture.WHITE);
        this.background.width = size;
        this.background.height = size;
        this.background.tint = 0xb2d8d8;
        this.background.anchor.set(0.5);

        this.border = new Sprite(Texture.WHITE);
        this.border.width = size + 0.25;
        this.border.height = size + 0.25;
        this.border.tint = 0x000000;
        this.border.anchor.set(0.5);

        this.addChild(this.border);
        this.addChild(this.background);
        this.interactive = false;
        this.interactiveChildren = false;
    }
}
*/
