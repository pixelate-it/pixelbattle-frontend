import { usePlaceStore, useSnapshotStore } from "@stores";
import type { Viewport } from "pixi-viewport";
import { Container, Sprite, Texture, type Renderer } from "pixi.js";
import { SnapshotFilter } from "./SnapshotFilter";

export class SnapshotShadow extends Sprite {
    shadowFilter: SnapshotFilter;

    constructor(viewport: Viewport) {
        super(Texture.WHITE);
        const size = usePlaceStore.getState().image!.size;

        this.setSize(size.x, size.y);

        this.shadowFilter = new SnapshotFilter();

        this.shadowFilter.updateUniforms(viewport);

        useSnapshotStore.subscribe(() => {
            this.visible = useSnapshotStore.getState().stage === "selection";
        });

        this.shadowFilter.padding = 0;
        this.shadowFilter.resolution = 1;

        this.filters = [this.shadowFilter];

        this.onRender = (renderer) => {
            this.shadowFilter.updateUniforms(viewport);
        };
    }
}
