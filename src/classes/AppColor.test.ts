import { describe, it, expect } from "vitest";
import { AppColor } from "./AppColor";

describe("AppColor", () => {
    it("treats equal colors as equal regardless of input format", () => {
        expect(new AppColor("#ff0000").equals(new AppColor("red"))).toBe(true);
    });

    it("treats different colors as not equal", () => {
        expect(new AppColor("#ff0000").equals(new AppColor("#00ff00"))).toBe(
            false
        );
    });

    it("picks black text on a light background", () => {
        expect(
            new AppColor("#ffffff")
                .getReadableColor()
                .equals(new AppColor("black"))
        ).toBe(true);
    });

    it("picks white text on a dark background", () => {
        expect(
            new AppColor("#000000")
                .getReadableColor()
                .equals(new AppColor("white"))
        ).toBe(true);
    });

    it("getRandom always produces an in-range color", () => {
        for (let i = 0; i < 20; i++) {
            expect(AppColor.getRandom().toNumber()).toBeGreaterThanOrEqual(0);
            expect(AppColor.getRandom().toNumber()).toBeLessThanOrEqual(
                0xffffff
            );
        }
    });

    it("converts to an rgb object", () => {
        expect(new AppColor("#ff8000").toRgbObject()).toEqual({
            r: 255,
            g: 128,
            b: 0
        });
    });

    it("converts primary colors to hsl", () => {
        expect(new AppColor("#ff0000").toHsl()).toEqual({
            h: 0,
            s: 100,
            l: 50
        });
        expect(new AppColor("#00ff00").toHsl()).toEqual({
            h: 120,
            s: 100,
            l: 50
        });
    });

    it("converts grayscale colors to hsl without a NaN hue", () => {
        expect(new AppColor("#808080").toHsl()).toEqual({
            h: 0,
            s: 0,
            l: 50
        });
        expect(new AppColor("black").toHsl()).toEqual({ h: 0, s: 0, l: 0 });
        expect(new AppColor("white").toHsl()).toEqual({ h: 0, s: 0, l: 100 });
    });

    it("round-trips hsl back through AppColor to the same hex", () => {
        const original = new AppColor("#3366cc");
        const roundTripped = new AppColor(original.toHsl());
        expect(roundTripped.toHex()).toBe(original.toHex());
    });
});
