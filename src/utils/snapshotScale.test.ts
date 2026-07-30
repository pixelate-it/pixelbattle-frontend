import { describe, it, expect } from "vitest";
import {
    MAX_SNAPSHOT_BYTES,
    clampSnapshotScale,
    safeSnapshotScale
} from "./snapshotScale";

const size = (width: number, height: number) => ({ width, height });

describe("safeSnapshotScale", () => {
    it("bounds the rendered canvas to the byte ceiling", () => {
        const selection = size(100, 100);
        const scale = safeSnapshotScale(selection);
        const bytes =
            selection.width * scale * selection.height * scale * 4;

        expect(bytes).toBeLessThanOrEqual(MAX_SNAPSHOT_BYTES);
        // One step past the truncation must not fit, or the bound is loose.
        const over = scale + 0.01;
        expect(
            selection.width * over * selection.height * over * 4
        ).toBeGreaterThan(MAX_SNAPSHOT_BYTES);
    });

    it("shrinks as the selection grows", () => {
        expect(safeSnapshotScale(size(10, 10))).toBeGreaterThan(
            safeSnapshotScale(size(100, 100))
        );
        expect(safeSnapshotScale(size(100, 100))).toBeGreaterThan(
            safeSnapshotScale(size(1000, 1000))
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

    it("leaves a selection with no area alone", () => {
        // Nothing to bound, and clamping to 0 would only trip the
        // "multiplier must be positive" guard on the way out.
        expect(clampSnapshotScale(3, size(0, 0))).toBe(3);
    });
});
