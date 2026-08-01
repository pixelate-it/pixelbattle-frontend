import { useOverlayStore } from "@stores";
import { Sprite, Texture } from "pixi.js";

export class OverlaySprite extends Sprite {
    private retry: ReturnType<typeof setTimeout> | null = null;
    private id = 0;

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
    }

    show() {
        this.visible = true;
        const state = useOverlayStore.getState();
        if (
            state.overlays[this.id] !== undefined &&
            state.overlays[this.id].image
        ) {
            this.texture = Texture.from({
                resource: state.overlays[this.id].image.canvas,
                scaleMode: "nearest",
            });
        }
    }
}
