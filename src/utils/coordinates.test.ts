import { describe, it, expect } from "vitest";
import { canvasCorner, fromRender, toRender } from "./coordinates";

describe("canvasCorner", () => {
    it("reads the corner off a canvas", () => {
        expect(
            canvasCorner({ width: 200, height: 200, minX: -50, minY: -25 }),
        ).toEqual({ x: -50, y: -25 });
    });

    it("treats a missing corner as the origin", () => {
        /* Not a fallback for an error case: a season that has never been
         * expanded leftwards or upwards really does sit on the origin. */
        expect(canvasCorner({ width: 100, height: 100 })).toEqual({
            x: 0,
            y: 0,
        });
        expect(canvasCorner(null)).toEqual({ x: 0, y: 0 });
        expect(canvasCorner(undefined)).toEqual({ x: 0, y: 0 });
    });
});

describe("render conversion", () => {
    /* 100x100 grown to 200x200 anchored centre. The artwork did not move; the
     * canvas now reaches 50 pixels further up and to the left than the season
     * started, so its corner is (-50, -50). */
    const corner = { x: -50, y: -50 };

    it("puts a coordinate where the image actually draws it", () => {
        expect(toRender({ x: 10, y: 10 }, corner)).toEqual({ x: 60, y: 60 });
        expect(fromRender({ x: 60, y: 60 }, corner)).toEqual({ x: 10, y: 10 });
    });

    it("is the identity while the canvas sits on the origin", () => {
        /* Which is why the change can land on `?x=&y=` without a migration:
         * every link shared so far was written on a canvas that had never
         * moved, so reading it as a coordinate reads exactly what was
         * written. */
        const zero = { x: 0, y: 0 };

        expect(toRender({ x: 7, y: 9 }, zero)).toEqual({ x: 7, y: 9 });
        expect(fromRender({ x: 7, y: 9 }, zero)).toEqual({ x: 7, y: 9 });
    });

    it("reads the space an expansion added as negative coordinates", () => {
        // The top-left of the grown image is outside the original artwork.
        expect(fromRender({ x: 5, y: 5 }, corner)).toEqual({
            x: -45,
            y: -45,
        });
    });

    it("does not clamp a coordinate the canvas no longer covers", () => {
        /* A link from a wider moment of the season, or a stencil dragged past
         * the edge. Clamping here would fold it onto the corner; callers that
         * need a position on the canvas clamp after converting. */
        expect(toRender({ x: -400, y: 900 }, corner)).toEqual({
            x: -350,
            y: 950,
        });
    });

    it("round-trips", () => {
        const point = { x: 123, y: 4 };

        expect(fromRender(toRender(point, corner), corner)).toEqual(point);
    });
});
