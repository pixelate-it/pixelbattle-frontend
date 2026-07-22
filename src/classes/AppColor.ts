import { Color, type ColorSource } from "pixi.js";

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

        return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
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
