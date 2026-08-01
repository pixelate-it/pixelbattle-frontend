import { Container, Sprite, Texture } from "pixi.js";
import { usePlaceStore, useSnapshotStore } from "@stores";
import { clamp } from "es-toolkit";

/** How far the canvas outside the selection is dimmed. */
const DIM_ALPHA = 0.75;

/**
 * Dims the canvas everywhere the selection is not.
 *
 * Four bands around the selection, in world space, rather than a canvas-sized
 * sheet with a hole punched in it by a filter. That filter never sampled its
 * own input - it decided each fragment from `gl_FragCoord` against a rectangle
 * uniform - but Pixi cannot know that, so every frame the snapshot tool was
 * open it took a render target from the pool, rendered a full-canvas white
 * sprite into it and threw it away. It also carried a GLSL program and nothing
 * else, which is what made the whole app WebGL-only: under a WebGPU renderer
 * Pixi silently skips a filter it cannot run, and skipping this one leaves
 * that white sprite drawn over the canvas as an opaque sheet.
 *
 * Sprites also put the geometry back into world space, where the selection is
 * measured, rather than the device pixels `gl_FragCoord` counts in - the
 * mismatch that used to drag the hole towards the corner of a phone screen.
 */
export class SnapshotShadow extends Container {
    private readonly top = new Sprite(Texture.WHITE);
    private readonly bottom = new Sprite(Texture.WHITE);
    private readonly left = new Sprite(Texture.WHITE);
    private readonly right = new Sprite(Texture.WHITE);

    constructor() {
        super();

        this.eventMode = "none";
        this.interactiveChildren = false;

        for (const band of [this.top, this.bottom, this.left, this.right]) {
            band.tint = 0x000000;
            band.alpha = DIM_ALPHA;
            this.addChild(band);
        }

        this.layout();

        /* Once per frame, including frames where this is hidden - the same
         * reason the filter's uniforms were filled in here. The selection is
         * dragged and the canvas can be swapped underneath it, and neither is
         * worth a subscription when the work is four rectangles. */
        this.onRender = () => this.layout();
    }

    private layout() {
        const canvas = usePlaceStore.getState().image?.size;
        if (!canvas) return;

        const state = useSnapshotStore.getState();
        const { pos, size } =
            state.currentStep === "first_capture"
                ? state.firstCapturing
                : state.selection;

        const left = clamp(pos.x, 0, canvas.x);
        const top = clamp(pos.y, 0, canvas.y);
        const right = clamp(pos.x + size.width, left, canvas.x);
        const bottom = clamp(pos.y + size.height, top, canvas.y);

        this.band(this.top, 0, 0, canvas.x, top);
        this.band(this.bottom, 0, bottom, canvas.x, canvas.y - bottom);
        this.band(this.left, 0, top, left, bottom - top);
        this.band(this.right, right, top, canvas.x - right, bottom - top);
    }

    private band(
        sprite: Sprite,
        x: number,
        y: number,
        width: number,
        height: number,
    ) {
        sprite.position.set(x, y);
        // A band with nothing to cover is left zero-sized rather than hidden:
        // a degenerate quad costs less than the branch would.
        sprite.setSize(Math.max(width, 0), Math.max(height, 0));
    }
}
