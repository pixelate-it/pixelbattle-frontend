import { Container, Sprite, Texture } from "pixi.js";
import { OverlayDragArrows } from "./OverlayDragArrows";

/**
 * The "this stencil is being moved" chrome: the whole stencil dimmed, with a
 * move icon over the middle of it.
 *
 * The dimming is this one backdrop. The arrows used to carry a second darkening
 * square of their own, from before that backdrop existed - and being a child of
 * the arrows sprite, which is scaled down to fit the icon's 256px texture into
 * the stencil, its size was in that scaled space. A 16px square on a 16px
 * stencil therefore rendered one canvas pixel wide: the black dot in the
 * corner of every stencil picked up, most obvious on a small one with a
 * transparent background, where nothing else covers it. Sizing it correctly
 * would have laid 50% black over the full width of a square stencil on top of
 * the 75% here, burying the artwork being positioned - so it is gone instead.
 *
 * A Container and not a Sprite: it draws nothing itself, it only groups the
 * backdrop and the icon. Pixi 8 deprecates adding children to a Sprite, and
 * this was one of the two places still doing it.
 */
export class OverlayDragAvatar extends Container {
    background = new Sprite(Texture.WHITE);
    arrows: OverlayDragArrows;

    constructor(width: number, height: number) {
        super();
        this.background.tint = 0x000000;
        this.background.alpha = 0.75;
        this.arrows = new OverlayDragArrows(width, height);
        this.addChild(this.background);
        this.addChild(this.arrows);
        this.alpha = 1;

        this.resize(width, height);
    }

    /**
     * Fits the backdrop to the stencil it covers.
     *
     * The size is not known once and for all at construction: a stencil that is
     * not the current one is built while it is hidden, and a hidden one is
     * parked on a 1x1 texture - so this used to be a single black pixel sitting
     * on the stencil's top-left corner, for the whole life of that sprite.
     */
    resize(width: number, height: number) {
        this.background.width = width;
        this.background.height = height;
        this.arrows.resize(width, height);
    }
}
