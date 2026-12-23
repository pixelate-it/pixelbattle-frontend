import type { AppImage } from "@classes";
import { useOverlayStore } from "@stores";
import { Sprite, Texture } from "pixi.js";

export class OverlaySprite extends Sprite {
    private id = 0;
    /** The image the current texture was built from, so show() can tell a
     * real change from the store simply having been written to again.
     *
     * The image rather than its canvas: AppImage builds that lazily now, so
     * comparing canvases would materialise one on every store write purely to
     * ask whether anything had changed. */
    private bound: AppImage | null = null;

    constructor(id: number) {
        super();
        this.id = id;
    }

    public override destroy(options?: Parameters<Sprite["destroy"]>[0]) {
        const texture = this.texture;
        const owned = this.bound !== null;

        super.destroy(options);

        if (owned) texture.destroy(true);
    }

    hide() {
        // Keep the owned texture through visibility toggles. Pixi can evict
        // its GPU data while hidden and show() reuses the same source.
        this.visible = false;
        if (
            this.bound &&
            this.bound !== useOverlayStore.getState().overlays[this.id]?.image
        ) {
            this.texture.destroy(true);
            this.texture = Texture.EMPTY;
            this.bound = null;
        }
    }

    show() {
        this.visible = true;

        const image = useOverlayStore.getState().overlays[this.id]?.image;
        if (!image) return;

        /* Only when the canvas behind it actually changed. This is called from
         * a store subscription, which fires on every write - including each
         * frame of a drag, and each opacity step - and a Texture built per call
         * meant the sprite spent those swapping its texture out from under the
         * renderer, and leaking the one it replaced. Which is what a stencil
         * that vanishes mid-drag and comes back when you let go looks like. */
        if (this.bound === image) return;

        const previous = this.texture;

        /* Still the canvas path, deliberately: a stencil is translucent, and a
         * buffer upload cannot be premultiplied on its way to the GPU (see
         * AppImage). Nothing is lost by it either - an overlay's pixels never
         * change after it is loaded, so this uploads exactly once. */
        this.bound = image;
        this.texture = Texture.from(
            {
                resource: image.canvas,
                scaleMode: "nearest",
            },
            true,
        );

        if (previous && previous !== Texture.EMPTY) previous.destroy(true);
    }
}
