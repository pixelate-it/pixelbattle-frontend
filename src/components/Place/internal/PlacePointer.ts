import { Container, Sprite, Point, Texture, Ticker } from "pixi.js";
import { usePlaceStore, usePaletteStore, useSettingsStore } from "@stores";
import { config } from "@config";

function getRandomArbitrary(min: number, max: number) {
    return Math.random() * (max - min) + min;
}

export class PlacePointer extends Container {
    public border: Sprite;
    public background: Sprite;
    private isShaking: boolean = false;
    private ticker: Ticker = new Ticker();
    private targetPosition: Point = new Point();

    constructor() {
        super();
        this.border = new Sprite(Texture.WHITE);
        this.background = new Sprite(Texture.WHITE);
        this.targetPosition = this.position.clone();

        this.setup();
        this.ticker.add((ticker) => {
            const { cursorMode } = useSettingsStore.getState();
            if (cursorMode === "visible") this.visible = true;
            if (cursorMode === "hidden") this.visible = false;
            if (useSettingsStore.getState().cursorMode === "smooth-visible") {
                if (
                    Number.isNaN(this.targetPosition.x) ||
                    Number.isNaN(this.targetPosition.y)
                )
                    return;
                this.x +=
                    (this.targetPosition.x - this.x) * 0.55 * ticker.deltaTime;
                this.y +=
                    (this.targetPosition.y - this.y) * 0.55 * ticker.deltaTime;
            } else this.position = this.targetPosition;
        });

        this.ticker.start();
    }

    public startShake() {
        const originalPosition = this.position.clone();
        const startTime = Date.now();

        const shake = (_time: number) => {
            this.targetPosition.x =
                originalPosition.x +
                getRandomArbitrary(-config.shakeAmount, config.shakeAmount);
            this.targetPosition.y =
                originalPosition.y +
                getRandomArbitrary(-config.shakeAmount, config.shakeAmount);

            this.isShaking = true;

            if (Date.now() - startTime > config.time.shake) {
                this.targetPosition.x = originalPosition.x;
                this.targetPosition.y = originalPosition.y;

                this.isShaking = false;
                return;
            }

            requestAnimationFrame(shake);
        };

        shake(0);
    }

    public setup() {
        this.border.anchor.set(0.5, 0.5);
        this.background.anchor.set(0.5, 0.5);
        this.border.scale.set(1 + config.hover.outlineSize);
        this.eventMode = "none";
        this.visible = false;
        this.zIndex = 9999;

        this.addChild(this.border, this.background);
    }

    public hover(point: Point) {
        const { cursorMode } = useSettingsStore.getState();
        this.visible = cursorMode === "hidden" ? false : true;

        if (this.isShaking) return;

        // this.position.set(point.x + 0.5, point.y + 0.5);
        this.targetPosition.set(point.x + 0.5, point.y + 0.5);
        this.scale.set(config.hover.scale);

        if (usePlaceStore.getState().image === null) {
            return;
        }

        const color = usePaletteStore.getState().selected;
        this.background.tint = color;
        this.border.tint = color.getReadableColor();
    }

    public out() {
        this.visible = false;
        this.scale.set(1);
    }
}
