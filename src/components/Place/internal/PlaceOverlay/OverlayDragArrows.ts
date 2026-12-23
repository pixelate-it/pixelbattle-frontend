import { requestPlaceFrame } from "@utils/placeFrame";
import { Assets, Sprite, Texture } from "pixi.js";

export class OverlayDragArrows extends Sprite {
    /** The stencil this sits on, so a later resize can be laid out again. */
    private area = { width: 0, height: 0 };
    private loaded = false;

    constructor(width: number, height: number) {
        super();

        /* Nothing to draw until the icon is here. Left visible, an unloaded
         * sprite is still a node at the overlay's origin, and every artefact
         * this class has produced has been something sitting at (0, 0). */
        this.visible = false;

        this.area = { width, height };
        void this.load();
    }

    private async load() {
        const texture = await Assets.load<Texture>({
            // Absolute, not relative: a bare "images/..." resolves against
            // the current URL's path, not the site root - fine on "/", but
            // "/users/:id" and "/tags/:id" (rendered by Home without a page
            // reload) sent this at "/users/<id>/images/..." instead, and the
            // request 404'd. See Icon's own href for the same fix.
            src: "/images/icons/arrows-move.min.svg",
            data: {
                width: 256,
                height: 256,
            },
            resolution: window.devicePixelRatio || 1,
        });

        // A stencil deleted while its icon was still loading would otherwise
        // have a texture assigned to a sprite that is already gone.
        if (this.destroyed) return;

        this.texture = texture;
        requestPlaceFrame();
        this.loaded = true;

        this.layout();
    }

    /**
     * Re-lays the icon out for a stencil of this size.
     *
     * Kept apart from the size itself because the icon arrives asynchronously:
     * setting a width on a sprite whose texture has not loaded divides by a
     * zero-sized texture, so the numbers are remembered and applied whenever
     * both halves are available.
     */
    resize(width: number, height: number) {
        this.area = { width, height };

        if (this.loaded) this.layout();
    }

    private layout() {
        const { width, height } = this.area;
        if (width <= 0 || height <= 0) return;

        // The largest square that fits, centred on whichever axis is longer.
        const size = Math.min(width, height);

        this.position.set((width - size) / 2, (height - size) / 2);
        this.width = size;
        this.height = size;
        this.visible = true;
    }
}
