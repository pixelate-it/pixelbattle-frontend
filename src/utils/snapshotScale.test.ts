import { describe, it, expect } from "vitest";
import {
    MAX_SNAPSHOT_BYTES,
    clampSnapshotScale,
    safeSnapshotScale,
} from "./snapshotScale";

const size = (width: number, height: number) => ({ width, height });

describe("safeSnapshotScale", () => {
    it("bounds the rendered canvas to the byte ceiling", () => {
        const selection = size(100, 100);
        const scale = safeSnapshotScale(selection);
        const bytes = selection.width * scale * selection.height * scale * 4;

        expect(bytes).toBeLessThanOrEqual(MAX_SNAPSHOT_BYTES);
        // The next whole multiplier up must not fit, or the bound is loose.
        const over = scale + 1;
        expect(
            selection.width * over * selection.height * over * 4,
        ).toBeGreaterThan(MAX_SNAPSHOT_BYTES);
    });

    /* The reported bug: the render allocates `width * scale` pixels, so a
     * fractional multiplier is a fractional canvas - taken as a whole number
     * of pixels while the drawing is still scaled by the fraction, which is
     * the snapshot coming out shifted. */
    it("only ever offers a whole multiplier", () => {
        for (const selection of [
            size(1, 1),
            size(7, 13),
            size(100, 100),
            size(999, 1001),
        ]) {
            expect(safeSnapshotScale(selection)).toBe(
                Math.trunc(safeSnapshotScale(selection)),
            );
        }
    });

    it("still offers x1 for a selection too large to upscale", () => {
        // Nothing is gained by refusing the one multiplier that renders the
        // selection as it is.
        expect(safeSnapshotScale(size(100, 100), 4)).toBe(1);
    });

    it("shrinks as the selection grows", () => {
        expect(safeSnapshotScale(size(10, 10))).toBeGreaterThan(
            safeSnapshotScale(size(100, 100)),
        );
        expect(safeSnapshotScale(size(100, 100))).toBeGreaterThan(
            safeSnapshotScale(size(1000, 1000)),
        );
    });

    it("reports 0 for a selection with no area", () => {
        expect(safeSnapshotScale(size(0, 0))).toBe(0);
        expect(safeSnapshotScale(size(100, 0))).toBe(0);
    });
});

describe("clampSnapshotScale", () => {
    it("leaves a multiplier the selection can afford", () => {
        expect(clampSnapshotScale(4, size(1000, 1000))).toBe(4);
    });

    it("clamps a multiplier carried over from a smaller selection", () => {
        // The reported path: x579 is legal on a 10x10 detail, and asks for a
        // 579000px canvas once the whole canvas is selected instead.
        const carried = safeSnapshotScale(size(10, 10));
        expect(clampSnapshotScale(carried, size(10, 10))).toBe(carried);

        const clamped = clampSnapshotScale(carried, size(1000, 1000));
        expect(clamped).toBeLessThan(carried);
        expect(clamped).toBe(safeSnapshotScale(size(1000, 1000)));
    });

    it("drops a fraction the field never should have committed", () => {
        expect(clampSnapshotScale(2.5, size(100, 100))).toBe(2);
    });

    it("leaves a selection with no area alone", () => {
        // Nothing to bound, and clamping to 0 would only trip the
        // "multiplier must be positive" guard on the way out.
        expect(clampSnapshotScale(3, size(0, 0))).toBe(3);
    });
});
