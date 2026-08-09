import { describe, it, expect } from "vitest";
import { AppColor } from "@classes";
import { nearestColor } from "./nearestColor";

const PALETTE = [0xffffff, 0x000000, 0xff0000, 0x00ff00, 0x0000ff, 0x808080];

describe("nearestColor", () => {
    it("returns the colour itself when it is in the set", () => {
        expect(nearestColor(PALETTE, new AppColor(0xff0000))).toBe(0xff0000);
    });

    it("snaps a near miss to its neighbour", () => {
        expect(nearestColor(PALETTE, new AppColor(0xf00505))).toBe(0xff0000);
    });

    /* The case plain Euclidean RGB gets wrong often enough to notice: it reads
       a mid grey as closer to a saturated primary than to grey. */
    it("reads a grey as a grey", () => {
        expect(nearestColor(PALETTE, new AppColor(0x7a7f83))).toBe(0x808080);
    });

    /* Infection's own colour. A player picking off an infected pixel on a
       season with a palette has to come away with something they can place. */
    it("snaps the infection colour into the palette", () => {
        const picked = nearestColor(PALETTE, new AppColor(0x4b2d5e));

        expect(PALETTE).toContain(picked);
    });

    it("has nothing to snap to without a palette", () => {
        expect(nearestColor([], new AppColor(0x123456))).toBeNull();
    });
});
