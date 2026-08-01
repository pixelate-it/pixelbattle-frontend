import { Assets, Sprite, Texture } from "pixi.js";

export class OverlayButton extends Sprite {
    constructor(src: string, xOffset: number, onClick: () => void) {
        super();

        this.eventMode = "static";
        this.setup(src);

        this.position.set(xOffset, -6);
        this.on("pointerup", onClick, this);

        this.alpha = 1;
    }

    async setup(src: string) {
        const texture = await Assets.load<Texture>({
            src,
            data: {
                width: 256,
                height: 256,
            },
            resolution: window.devicePixelRatio || 1,
        });

        this.texture = texture;
        this.width = 5;
        this.height = 5;
    }
}
