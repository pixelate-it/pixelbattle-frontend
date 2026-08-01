import { Assets, Sprite, Texture } from "pixi.js";

export class OverlayDragArrows extends Sprite {
    backgroundTint: Sprite = new Sprite(Texture.WHITE);

    constructor(width: number, height: number) {
        super();
        this.backgroundTint.tint = "rgba(0,0,0,0.5)";
        this.setup(width, height);
        this.addChild(this.backgroundTint);
    }

    async setup(width: number, height: number) {
        const texture = await Assets.load<Texture>({
            src: "images/icons/arrows-move.min.svg",
            data: {
                width: 256,
                height: 256,
            },
            resolution: window.devicePixelRatio || 1,
        });

        this.texture = texture;

        let size = width;

        if (height / size < width / size) {
            size *= height / size;
            this.position.set(width / 2 - size / 2, 0);
        } else {
            size *= width / size;
            this.position.set(0, height / 2 - size / 2);
        }
        this.width = size;
        this.height = size;
        this.backgroundTint.setSize(size, size);
        this.backgroundTint.position.set(0, 0);
        this.alpha = 1;
    }
}
