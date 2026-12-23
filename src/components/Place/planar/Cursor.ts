import type { Layer } from "@pixelate-it/planar";

import { Point } from "@classes/Point";
import { config } from "@config";
import { activeColor, useSettingsStore } from "@stores";
import { requestPlaceFrame } from "@utils/placeFrame";

import { PixelInfoTracker } from "../internal/PixelInfoTracker";

export class Cursor {
    private readonly tracker = new PixelInfoTracker(this);
    private readonly target = new Point();

    private readonly fill: Layer = {};
    private readonly border: Layer = {};

    private x = 0;
    private y = 0;
    private until = 0;
    private visible = false;

    get pixel() {
        return this.visible ? this.target : null;
    }

    move(point: Point) {
        if (this.visible && point.equals(this.target)) return;

        this.tracker.onHover(point);
    }

    leave = () => {
        if (this.visible) this.tracker.onOut();
    };

    hover(point: Point) {
        if (!this.visible) {
            this.x = point.x + 0.5;
            this.y = point.y + 0.5;
        }

        this.visible = true;
        this.target.copyFrom(point);

        requestPlaceFrame();
    }

    out() {
        this.visible = false;
        this.until = 0;

        requestPlaceFrame();
    }

    shake() {
        this.until = performance.now() + config.time.shake;

        requestPlaceFrame();
    }

    draw(layers: Layer[], ms: number) {
        const { cursorMode } = useSettingsStore.getState();

        if (!this.visible || cursorMode === "hidden") return false;

        const shaking = performance.now() < this.until;
        const jitter = () => (Math.random() * 2 - 1) * config.shakeAmount;

        const x = this.target.x + 0.5 + (shaking ? jitter() : 0);
        const y = this.target.y + 0.5 + (shaking ? jitter() : 0);

        const smoothing =
            cursorMode === "smooth-visible" &&
            Math.max(Math.abs(x - this.x), Math.abs(y - this.y)) > 0.0001;

        const amount = smoothing ? 1 - 0.45 ** (ms * 0.06) : 1;

        this.x += (x - this.x) * amount;
        this.y += (y - this.y) * amount;

        const color = activeColor();

        if (this.fill.color !== color.toNumber()) {
            this.fill.color = color.toNumber();
            this.border.color = color.getReadableColor().toNumber();
        }

        this.center(this.fill, config.hover.scale);
        this.center(
            this.border,
            config.hover.scale * (1 + config.hover.outlineSize),
        );

        layers.push(this.border, this.fill);

        return shaking || smoothing;
    }

    private center(layer: Layer, side: number) {
        layer.x = this.x - side / 2;
        layer.y = this.y - side / 2;
        layer.width = side;
        layer.height = side;
    }

    destroy() {
        this.tracker.destroy();
    }
}
