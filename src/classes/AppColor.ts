import { colord, extend, type AnyColor } from "colord";
import names from "colord/plugins/names";

extend([names]);

type ColorSource = AnyColor | number | number[] | Uint8Array;

/**
 * Luminance floor for a color used as text on the app's backgrounds.
 *
 * Contrast against `#000` is `(L + 0.05) / 0.05`, so 0.175 is WCAG AA's 4.5:1
 * for body text. These are small labels, so the stricter figure is the right
 * one - the cost is that very dark hues come back noticeably lighter.
 */
const MIN_LUMINANCE_ON_DARK = 0.175;

export class AppColor {
    private readonly rgb: number;
    public readonly alpha: number;

    constructor(value: ColorSource) {
        if (typeof value === "number") {
            this.rgb = value & 0xffffff;
            this.alpha = 1;
            return;
        }

        if (value instanceof Uint8Array || Array.isArray(value)) {
            const scale = value instanceof Uint8Array ? 1 : 255;
            const r = Math.round(value[0] * scale);
            const g = Math.round(value[1] * scale);
            const b = Math.round(value[2] * scale);

            this.rgb = (r << 16) | (g << 8) | b;
            this.alpha = value.length > 3 ? (value[3] * scale) / 255 : 1;
            return;
        }

        const parsed = colord(value);

        if (!parsed.isValid()) throw new TypeError("Invalid color");

        const { r, g, b, a } = parsed.toRgb();

        this.rgb = (r << 16) | (g << 8) | b;
        this.alpha = a;
    }

    get red() {
        return (this.rgb >>> 16) / 255;
    }

    get green() {
        return ((this.rgb >>> 8) & 255) / 255;
    }

    get blue() {
        return (this.rgb & 255) / 255;
    }

    public toUint8RgbArray() {
        return [this.rgb >>> 16, (this.rgb >>> 8) & 255, this.rgb & 255];
    }

    public toNumber() {
        return this.rgb;
    }

    public toHex() {
        return "#" + this.rgb.toString(16).padStart(6, "0");
    }

    public equals(color: AppColor) {
        return this.rgb === color.rgb;
    }

    public toRgbObject() {
        const [r, g, b] = this.toUint8RgbArray();
        return { r, g, b };
    }

    public toHsl() {
        const [r, g, b] = this.toUint8RgbArray().map((v) => v / 255);
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const l = (max + min) / 2;

        if (max === min) {
            return { h: 0, s: 0, l: Math.round(l * 100) };
        }

        const d = max - min;
        const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

        let h: number;
        switch (max) {
            case r:
                h = (g - b) / d + (g < b ? 6 : 0);
                break;
            case g:
                h = (b - r) / d + 2;
                break;
            default:
                h = (r - g) / d + 4;
        }
        h *= 60;

        return {
            h: Math.round(h),
            s: Math.round(s * 100),
            l: Math.round(l * 100),
        };
    }

    /**
     * Relative luminance, per WCAG 2.
     *
     * Not the same thing as HSL lightness: this is weighted for how the eye
     * actually responds, which is why a pure blue reads far darker than a pure
     * yellow at identical "lightness".
     */
    public get luminance() {
        const [r, g, b] = this.toUint8RgbArray().map((value) => {
            const channel = value / 255;

            return channel <= 0.03928
                ? channel / 12.92
                : ((channel + 0.055) / 1.055) ** 2.4;
        });

        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    }

    /**
     * The same color, lightened just enough to be legible on the app's
     * near-black surfaces.
     *
     * Every panel background here is `#000` or close to it, so a user-chosen
     * color is free to be invisible - a black tag disappears completely, and
     * a saturated blue is barely better at 2.4:1. Hue and saturation are kept,
     * only lightness moves, so a team's color stays recognisably theirs.
     *
     * Black has no hue to preserve and comes back as a grey. That is the
     * honest answer: it was never going to be legible as itself.
     */
    public onDarkSurface(minLuminance = MIN_LUMINANCE_ON_DARK) {
        if (this.luminance >= minLuminance) return this;

        const { h, s, l } = this.toHsl();

        for (let lightness = l + 1; lightness <= 100; lightness++) {
            const candidate = new AppColor({ h, s, l: lightness });

            if (candidate.luminance >= minLuminance) return candidate;
        }

        // Fully saturated hues can top out below the floor; white always clears.
        return new AppColor("white");
    }

    public getReadableColor() {
        const [red, green, blue] = this.toUint8RgbArray();

        // https://stackoverflow.com/questions/3942878/how-to-decide-font-color-in-white-or-black-depending-on-background-color/3943023#3943023
        const isBlack = red * 0.299 + green * 0.587 + blue * 0.114 > 186;

        return isBlack ? new AppColor("black") : new AppColor("white");
    }

    static getRandom() {
        return new AppColor(Math.floor(Math.random() * 0xffffff));
    }
}
