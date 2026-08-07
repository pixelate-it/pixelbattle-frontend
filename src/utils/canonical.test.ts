import { describe, it, expect } from "vitest";
import { canvasOrigin, toCanonical, toLocal } from "./canonical";

describe("canvasOrigin", () => {
    it("reads the origin off a canvas", () => {
        expect(
            canvasOrigin({ width: 200, height: 200, originX: 50, originY: 25 }),
        ).toEqual({ x: 50, y: 25 });
    });

    it("treats a missing origin as zero", () => {
        /* Not a fallback for an error case: an older backend omits the fields,
         * and a season that has never been expanded really is at zero. */
        expect(canvasOrigin({ width: 100, height: 100 })).toEqual({
            x: 0,
            y: 0,
        });
        expect(canvasOrigin(null)).toEqual({ x: 0, y: 0 });
        expect(canvasOrigin(undefined)).toEqual({ x: 0, y: 0 });
    });
});

describe("canonical coordinates", () => {
    /* 100x100 grown to 200x200 anchored centre: what was at (10, 10) is now at
     * (60, 60), without anybody having painted anything. */
    const origin = { x: 50, y: 50 };

    it("keeps a coordinate on its artwork across an expansion", () => {
        expect(toCanonical({ x: 60, y: 60 }, origin)).toEqual({
            x: 10,
            y: 10,
        });
        expect(toLocal({ x: 10, y: 10 }, origin)).toEqual({ x: 60, y: 60 });
    });

    it("is the identity before the first expansion", () => {
        /* Which is why the change can land on `?x=&y=` without a migration:
         * every link shared so far was written at a zero origin, so reading it
         * as canonical is reading exactly what was written. */
        const zero = { x: 0, y: 0 };

        expect(toCanonical({ x: 7, y: 9 }, zero)).toEqual({ x: 7, y: 9 });
        expect(toLocal({ x: 7, y: 9 }, zero)).toEqual({ x: 7, y: 9 });
    });

    it("goes negative for art in space the expansion added", () => {
        // Local (5, 5) of the grown canvas is outside the original artwork.
        expect(toCanonical({ x: 5, y: 5 }, origin)).toEqual({
            x: -45,
            y: -45,
        });
    });

    it("round-trips", () => {
        const local = { x: 123, y: 4 };

        expect(toLocal(toCanonical(local, origin), origin)).toEqual(local);
    });
});
