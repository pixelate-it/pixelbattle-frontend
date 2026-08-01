import { Sprite, Texture } from "pixi.js";
import { OverlayDragArrows } from "./OverlayDragArrows";

export class OverlayDragAvatar extends Sprite {
    background = new Sprite(Texture.WHITE);
    arrows: OverlayDragArrows;

    constructor(width: number, height: number) {
        super();
        this.background.tint = 0x000000;
        this.background.alpha = 0.75;
        this.background.width = width;
        this.background.height = height;
        this.arrows = new OverlayDragArrows(width, height);
        this.addChild(this.background);
        this.addChild(this.arrows);
        this.alpha = 1;
    }
}
