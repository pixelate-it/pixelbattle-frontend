import { Container, Sprite, Texture } from "pixi.js";

export class SnapshotCorner extends Container {
    border: Sprite;
    background: Sprite;

    constructor(size: number) {
        super();

        this.background = new Sprite(Texture.WHITE);
        this.background.width = size;
        this.background.height = size;
        this.background.tint = 0x66b2b2;
        this.background.anchor.set(0.5);

        this.border = new Sprite(Texture.WHITE);
        this.border.width = size + 0.25;
        this.border.height = size + 0.25;
        this.border.tint = 0x004c4c;
        this.border.anchor.set(0.5);

        this.addChild(this.border);
        this.addChild(this.background);
        this.interactive = false;
        this.interactiveChildren = false;
    }
}
