import { config } from "@config";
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
        this.border.width = size + config.snapshot.cornerSize / 4;
        this.border.height = size + config.snapshot.cornerSize / 4;
        this.border.tint = 0x004c4c;
        this.border.anchor.set(0.5);

        this.addChild(this.border);
        this.addChild(this.background);
        this.interactive = false;
        this.interactiveChildren = false;

        let time = performance.now();
        let pulseTime = 0;
        this.onRender = (_renderer) => {
            const current = performance.now();
            const timeFix = (time - current) / (1000 / 60);
            time = current;

            pulseTime += 0.1 * timeFix;

            this.alpha = (Math.sin(pulseTime) + 1) / 2 + 0.25;
        };
    }
}
