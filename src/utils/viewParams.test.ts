import { describe, it, expect } from "vitest";
import {
    readHistoryParam,
    readViewParams,
    viewParamsUrl,
    writeHistoryParam,
    writeViewParams,
} from "./viewParams";

describe("readViewParams", () => {
    it("reads a full view", () => {
        expect(readViewParams("?x=6&y=7&zoom=12.5")).toEqual({
            x: 6,
            y: 7,
            zoom: 12.5,
        });
    });

    it("accepts a leading ? or not", () => {
        expect(readViewParams("x=1&y=2")).toEqual({ x: 1, y: 2 });
    });

    it("treats zoom as optional", () => {
        expect(readViewParams("?x=0&y=0")).toEqual({ x: 0, y: 0 });
    });

    it("keeps other params out of the way", () => {
        expect(readViewParams("?foo=bar&x=3&y=4")).toEqual({ x: 3, y: 4 });
    });

    // A lone zoom has nothing to centre on, and a half-parsed link should fall
    // back to the default framing rather than jump somewhere arbitrary.
    it.each(["", "?zoom=4", "?x=5", "?y=5", "?x=a&y=b", "?x=&y="])(
        "rejects %s",
        (search) => {
            expect(readViewParams(search)).toBe(null);
        },
    );

    it("drops a non-positive zoom rather than collapsing the viewport", () => {
        expect(readViewParams("?x=1&y=1&zoom=0")).toEqual({ x: 1, y: 1 });
        expect(readViewParams("?x=1&y=1&zoom=-3")).toEqual({ x: 1, y: 1 });
    });
});

describe("writeViewParams", () => {
    it("rounds coordinates to whole pixels", () => {
        expect(writeViewParams({ x: 6.7, y: 7.2 })).toBe("?x=7&y=7");
    });

    it("trims zoom to two decimals and drops trailing zeroes", () => {
        expect(writeViewParams({ x: 0, y: 0, zoom: 12 })).toBe(
            "?x=0&y=0&zoom=12",
        );
        expect(writeViewParams({ x: 0, y: 0, zoom: 12.3456 })).toBe(
            "?x=0&y=0&zoom=12.35",
        );
    });

    it("preserves unrelated params already in the query", () => {
        expect(writeViewParams({ x: 1, y: 2 }, "?foo=bar")).toBe(
            "?foo=bar&x=1&y=2",
        );
    });

    it("removes a stale zoom when none is given", () => {
        expect(writeViewParams({ x: 1, y: 2 }, "?zoom=9")).toBe("?x=1&y=2");
    });

    it("round-trips through readViewParams", () => {
        const view = { x: 42, y: 17, zoom: 8.25 };

        expect(readViewParams(writeViewParams(view))).toEqual(view);
    });
});

describe("viewParamsUrl", () => {
    it("builds an absolute link off the current location", () => {
        const location = {
            origin: "https://pixelbattle.fun",
            pathname: "/",
            search: "?zoom=3",
        } as Location;

        expect(viewParamsUrl({ x: 5, y: 6, zoom: 4 }, location)).toBe(
            "https://pixelbattle.fun/?zoom=4&x=5&y=6",
        );
    });
});

describe("readHistoryParam", () => {
    it("reads a shared moment", () => {
        expect(readHistoryParam("?ts=1785331465170")).toBe(1785331465170);
    });

    it("reads it regardless of the camera params", () => {
        /* Deliberately independent of readViewParams, which returns null
         * without both coordinates - a link to a moment must not be thrown
         * away for want of an x. */
        expect(readHistoryParam("?ts=1000")).toBe(1000);
        expect(readHistoryParam("?x=5&y=6&zoom=3&ts=1000")).toBe(1000);
    });

    it("ignores a broken value rather than seeking to the epoch", () => {
        for (const search of ["", "?ts=", "?ts=abc", "?ts=0", "?ts=-5"]) {
            expect(readHistoryParam(search)).toBeNull();
        }
    });
});

describe("writeHistoryParam", () => {
    it("adds the moment", () => {
        expect(writeHistoryParam(1785331465170)).toBe("?ts=1785331465170");
    });

    it("rounds, since the scrubber works in fractions of a season", () => {
        expect(writeHistoryParam(1000.6)).toBe("?ts=1001");
    });

    it("leaves the camera params alone", () => {
        // Both writers share the URL; neither may drop the other's keys.
        expect(writeHistoryParam(1000, "?x=5&y=6&zoom=3")).toBe(
            "?x=5&y=6&zoom=3&ts=1000",
        );
    });

    it("clears it on the way back to the present", () => {
        expect(writeHistoryParam(null, "?x=5&y=6&ts=1000")).toBe("?x=5&y=6");
    });

    it("returns an empty string rather than a dangling question mark", () => {
        expect(writeHistoryParam(null, "?ts=1000")).toBe("");
    });

    it("survives a camera write, and vice versa", () => {
        /* The camera rewrites x/y/zoom on every settled move while a history
         * view is open - the moment has to still be there afterwards. */
        const withMoment = writeHistoryParam(1000, "?x=1&y=2");
        const afterCameraMove = writeViewParams({ x: 9, y: 9 }, withMoment);

        expect(readHistoryParam(afterCameraMove)).toBe(1000);
        expect(readViewParams(afterCameraMove)).toEqual({ x: 9, y: 9 });
    });
});
