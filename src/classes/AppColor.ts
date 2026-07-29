import { Color, type ColorSource } from "pixi.js";

/**
 * Luminance floor for a colour used as text on the app's backgrounds.
 *
 * Contrast against `#000` is `(L + 0.05) / 0.05`, so 0.175 is WCAG AA's 4.5:1
 * for body text. These are small labels, so the stricter figure is the right
 * one - the cost is that very dark hues come back noticeably lighter.
 */
const MIN_LUMINANCE_ON_DARK = 0.175;

export class AppColor extends Color {
    constructor(value: ColorSource) {
        super(value);
    }

    public equals(color: Color) {
        return this.toNumber() === color.toNumber();
    }

    public toRgbObject() {
        const [r, g, b] = this.toUint8RgbArray();
        return { r, g, b };
    }

    // Pixi's Color has no HSL getter (only HSL as an *input* format), so this
    // is the standard RGB->HSL conversion, done by hand.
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
     * The same colour, lightened just enough to be legible on the app's
     * near-black surfaces.
     *
     * Every panel background here is `#000` or close to it, so a user-chosen
     * colour is free to be invisible - a black tag disappears completely, and
     * a saturated blue is barely better at 2.4:1. Hue and saturation are kept,
     * only lightness moves, so a team's colour stays recognisably theirs.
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
