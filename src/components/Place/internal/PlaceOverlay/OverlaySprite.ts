import { useOverlayStore } from "@stores";
import { Sprite, Texture } from "pixi.js";

export class OverlaySprite extends Sprite {
    private retry: ReturnType<typeof setTimeout> | null = null;
    private id = 0;
    /** The canvas the current texture was built from, so show() can tell a
     * real change from the store simply having been written to again. */
    private bound: HTMLCanvasElement | null = null;

    constructor(id: number) {
        super();
        this.id = id;
    }

    /**
     * Sprites are dropped whenever an overlay is removed, not only when the
     * canvas tears down - so releasing the subscription matters twice over.
     * Left attached, a removed overlay's sprite kept running update() (and
     * rebuilding textures) on every store change for the life of the page.
     */
    public override destroy(options?: Parameters<Sprite["destroy"]>[0]) {
        if (this.retry !== null) {
            clearTimeout(this.retry);
            this.retry = null;
        }

        /* show() builds a texture per call, so this sprite owns whichever one
         * is currently bound - unless it is the shared Texture.WHITE that
         * hide() parks here, which must outlive every sprite. */
        const texture = this.texture;
        const owned = texture && texture !== Texture.WHITE;

        super.destroy(options);

        if (owned) texture.destroy(true);
    }

    hide() {
        this.visible = false;

        this.texture = Texture.WHITE;
        /* Parking Texture.WHITE here is a texture change like any other, and
         * show() skips its work when `bound` says the canvas behind the sprite
         * has not moved. Left standing, that made the pair a one-way door:
         * hide() swapped the picture for a white 1x1, show() saw the same
         * canvas as before and returned, and the stencil came back as a white
         * rectangle of the right size - which is exactly what cycling the view
         * mode looked like, right down to the colours still being pickable
         * (those are read from the store, not from this sprite) and a reload
         * putting it back. */
        this.bound = null;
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
        if (this.bound === image.canvas) return;

        const previous = this.texture;

        this.bound = image.canvas;
        this.texture = Texture.from({
            resource: image.canvas,
            scaleMode: "nearest",
        });

        if (previous && previous !== Texture.WHITE) previous.destroy(true);
    }
}
