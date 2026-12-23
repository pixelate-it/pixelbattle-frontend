import type { Viewport } from "pixi-viewport";
import { Graphics } from "pixi.js";
import { useGridStore, usePlaceStore } from "@stores";

const MIN_SCALE = 4;
const PAD = 32;

/** Cache a padded visible rectangle so a pan needn't rebuild every line. */
export class PlaceGrid extends Graphics {
    private left = 0;
    private top = 0;
    private right = 0;
    private bottom = 0;
    private worldWidth = 0;
    private worldHeight = 0;

    constructor(private readonly viewport: Viewport) {
        super();
        this.eventMode = "none";
        this.visible = false;
    }

    public sync() {
        const v = this.viewport;
        const size = usePlaceStore.getState().image?.size;
        if (
            !size ||
            !useGridStore.getState().visible ||
            v.scale.x < MIN_SCALE
        ) {
            this.visible = false;
            return;
        }
        const x0 = Math.max(0, Math.floor(v.left));
        const y0 = Math.max(0, Math.floor(v.top));
        const x1 = Math.min(size.x, Math.ceil(v.right));
        const y1 = Math.min(size.y, Math.ceil(v.bottom));
        this.visible = x0 < x1 && y0 < y1;
        if (!this.visible) return;
        if (
            size.x === this.worldWidth &&
            size.y === this.worldHeight &&
            x0 >= this.left &&
            x1 <= this.right &&
            y0 >= this.top &&
            y1 <= this.bottom
        )
            return;

        this.worldWidth = size.x;
        this.worldHeight = size.y;
        this.left = Math.max(0, x0 - PAD);
        this.right = Math.min(size.x, x1 + PAD);
        this.top = Math.max(0, y0 - PAD);
        this.bottom = Math.min(size.y, y1 + PAD);
        this.clear();
        for (let x = this.left; x <= this.right; x++)
            this.moveTo(x, this.top).lineTo(x, this.bottom);
        for (let y = this.top; y <= this.bottom; y++)
            this.moveTo(this.left, y).lineTo(this.right, y);
        this.stroke({
            width: 1,
            color: 0x888888,
            alpha: 0.35,
            pixelLine: true,
        });
    }
}
