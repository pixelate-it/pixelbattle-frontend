import { usePlaceStore } from "@stores";
import type { Viewport } from "pixi-viewport";
import { Sprite, Texture } from "pixi.js";
import { SnapshotFilter } from "./SnapshotFilter";

export class SnapshotShadow extends Sprite {
    shadowFilter: SnapshotFilter;

    constructor(viewport: Viewport) {
        super(Texture.WHITE);
        const size = usePlaceStore.getState().image!.size;

        this.setSize(size.x, size.y);

        this.shadowFilter = new SnapshotFilter(viewport);

        this.shadowFilter.padding = 0;
        this.shadowFilter.resolution = 1;

        this.filters = [this.shadowFilter];

        /* Runs once per frame before the frame's instructions are executed -
         * including on frames where this sprite is hidden - so there is no
         * first frame drawn from uniforms nobody has filled in yet. */
        this.onRender = (renderer) => {
            this.shadowFilter.updateUniforms(viewport, renderer.resolution);
        };
    }
}
