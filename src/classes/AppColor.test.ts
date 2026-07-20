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
});
