import { usePlaceStore, useSnapshotStore } from "@stores";
import type { Viewport } from "pixi-viewport";
import { Container, Sprite, Texture } from "pixi.js";
import { SnapshotFilter } from "./SnapshotFilter";

export class SnapshotShadow extends Sprite {
    shadowFilter: SnapshotFilter;

    constructor(viewport: Viewport) {
        super(Texture.WHITE);
        const size = usePlaceStore.getState().image!.size;

        const background = new Sprite(Texture.WHITE);
        this.addChild(background);

        this.tint = 0xff0000;
        this.alpha = 0.5;

        this.setSize(size.x, size.y);

        this.shadowFilter = new SnapshotFilter(this);

        this.shadowFilter.updateUniforms(this, viewport);

        useSnapshotStore.subscribe((next, prev) => {
            if (
                next.position.x !== prev.position.x ||
                next.position.y !== prev.position.y ||
                next.size.x !== prev.size.x ||
                next.size.y !== prev.size.y
            )
                this.shadowFilter.updateUniforms(this, viewport);
            this.visible = next.stage === "selection";
        });

        this.filters = [this.shadowFilter];
    }
}
