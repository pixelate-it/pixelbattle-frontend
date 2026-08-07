import {
    Container,
    Sprite,
    Point,
    Texture,
    Ticker,
    type DestroyOptions,
} from "pixi.js";
import { usePlaceStore, usePaletteStore, useSettingsStore } from "@stores";
import { config } from "@config";

function getRandomArbitrary(min: number, max: number) {
    return Math.random() * (max - min) + min;
}

/**
 * How much of the remaining distance the smooth cursor covers in one 60 Hz
 * frame.
 *
 * Applied as decay (`1 - rest ** frames`) rather than multiplied by the
 * frame's delta, and that is the whole fix rather than a refinement. Scaled
 * linearly, the step is `0.55 * deltaTime`, which passes 1 as soon as a frame
 * takes longer than ~30 ms: the cursor lands *past* the pixel it is heading
 * for, comes back past it the next frame, and rings around it - which is
 * exactly the "smooth cursor suddenly became twitchy" report, since it needs
 * nothing but the tab dropping under ~33 fps to start and nothing but a return
 * to full speed to stop. Reloading does not clear it because the frame rate is
 * the condition.
 *
 * Decay cannot overshoot at any frame length, and moves the cursor the same
 * distance per unit of *time* rather than per frame, so the animation looks
 * the same at 30, 60 or 144 Hz instead of only at the one it was tuned on.
 */
const SMOOTHING_PER_FRAME = 0.55;

export class PlacePointer extends Container {
    public border: Sprite;
    public background: Sprite;
    private isShaking: boolean = false;
    /** Whether the pointer is on a pixel at all - see the ticker. */
    private hovering = false;
    private ticker: Ticker = new Ticker();
    private targetPosition: Point = new Point();
    /** Where the shake returns to, and when it stops. */
    private shakeOrigin: Point = new Point();
    private shakeUntil = 0;

    constructor() {
        super();
        this.border = new Sprite(Texture.WHITE);
        this.background = new Sprite(Texture.WHITE);
        this.targetPosition = this.position.clone();

        this.setup();
        this.ticker.add((ticker) => {
            this.advanceShake();

            const { cursorMode } = useSettingsStore.getState();
            /* `hovering`, not an unconditional `true`. The cursor is a
             * highlight of the pixel under the pointer, and before the pointer
             * has been over one there is no pixel to highlight - so the "Виден"
             * mode used to open the page with the marker sitting on world
             * (0, 0), half off the corner of the canvas, on top of nothing the
             * player had pointed at. Same reason it has to go out again when
             * the pointer leaves the canvas. */
            if (cursorMode === "visible") this.visible = this.hovering;
            if (cursorMode === "hidden") this.visible = false;
            if (useSettingsStore.getState().cursorMode === "smooth-visible") {
                if (
                    Number.isNaN(this.targetPosition.x) ||
                    Number.isNaN(this.targetPosition.y)
                )
                    return;
                const step =
                    1 -
                    (1 - SMOOTHING_PER_FRAME) ** Math.max(ticker.deltaTime, 0);

                this.x += (this.targetPosition.x - this.x) * step;
                this.y += (this.targetPosition.y - this.y) * step;
            } else this.position = this.targetPosition;
        });

        this.ticker.start();
    }

    /**
     * The ticker this container already runs drives the shake, rather than a
     * requestAnimationFrame loop of its own.
     *
     * Two of those loops could be in the air at once - a second refused
     * placement while the first was still shaking - and then the earlier one
     * to expire would put the pointer back and clear `isShaking` out from
     * under the later one, which went on jittering a pointer that had been
     * declared still.
     */
    private advanceShake() {
        if (!this.isShaking) return;

        if (Date.now() > this.shakeUntil) {
            this.targetPosition.copyFrom(this.shakeOrigin);
            this.isShaking = false;
            return;
        }

        this.targetPosition.set(
            this.shakeOrigin.x +
                getRandomArbitrary(-config.shakeAmount, config.shakeAmount),
            this.shakeOrigin.y +
                getRandomArbitrary(-config.shakeAmount, config.shakeAmount),
        );
    }

    public startShake() {
        /* Only a shake that isn't already running takes its origin: taken
         * again mid-shake it would be a jittered position, and the pointer
         * would end up wherever the jitter had reached. From the target
         * rather than from `position`, which under the smooth cursor is
         * still on its way there. */
        if (!this.isShaking) this.shakeOrigin.copyFrom(this.targetPosition);

        this.isShaking = true;
        this.shakeUntil = Date.now() + config.time.shake;
    }

    /**
     * Pixi's teardown walks the display list, and this ticker is not on it -
     * left running it goes on ticking against a destroyed container for the
     * life of the page, one leak per remount.
     */
    public override destroy(options?: DestroyOptions) {
        this.ticker.destroy();

        super.destroy(options);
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
        /* Whether this is the pointer arriving on the canvas rather than
         * moving across it - see the snap below. */
        const arriving = !this.hovering;

        this.hovering = true;
        this.visible = cursorMode === "hidden" ? false : true;

        if (this.isShaking) return;

        // this.position.set(point.x + 0.5, point.y + 0.5);
        this.targetPosition.set(point.x + 0.5, point.y + 0.5);
        this.scale.set(config.hover.scale);

        /* The smooth cursor is only smooth for a journey the player can see.
         * Its position survives going out - nothing moves it while it is
         * hidden - so coming back anywhere else on the canvas had it fly in
         * from wherever it was left, across artwork the pointer never crossed,
         * and the first moments after re-entering were spent watching it
         * catch up. The same jump opened the page: the marker starts at the
         * world's corner and the first hover is the trip out of it.
         *
         * So an arrival is placed rather than animated. Every move after it is
         * a move the pointer really made, and those are what the easing is
         * for. */
        if (arriving) this.position.copyFrom(this.targetPosition);

        if (usePlaceStore.getState().image === null) {
            return;
        }

        const color = usePaletteStore.getState().selected;
        this.background.tint = color;
        this.border.tint = color.getReadableColor();
    }

    public out() {
        this.hovering = false;
        this.visible = false;
        this.scale.set(1);
    }
}
