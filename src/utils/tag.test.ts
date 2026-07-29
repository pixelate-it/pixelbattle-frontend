import { describe, expect, it } from "vitest";
import { AppColor } from "@classes";
import { isValidTagName, TAG_NAME_MAX_LENGTH, tagColour } from "./tag";

/* Every panel this renders on is #000, so contrast against black is simply
   (L + 0.05) / 0.05. */
const contrastOnBlack = (hex: string) =>
    (new AppColor(hex).luminance + 0.05) / 0.05;

describe("isValidTagName", () => {
    it("accepts every character the server's NAME_SCHEMA allows", () => {
        for (const value of ["a", "Z", "0", "a_b", "a-b", "Void", "aZ0_-"]) {
            expect(isValidTagName(value)).toBe(true);
        }
    });

    it("rejects what the server would 400 on", () => {
        /* Not cosmetic: the search field runs this on every keystroke, and
         * without it each rejected character is a wasted round trip that comes
         * back as an error toast. */
        for (const value of [
            "",
            " ",
            "a b",
            "тег",
            "a.b",
            "a*",
            "a+b",
            "a/b",
        ]) {
            expect(isValidTagName(value)).toBe(false);
        }
    });

    it("holds the same length bound as the schema", () => {
        expect(isValidTagName("a".repeat(TAG_NAME_MAX_LENGTH))).toBe(true);
        expect(isValidTagName("a".repeat(TAG_NAME_MAX_LENGTH + 1))).toBe(false);
    });
});

describe("tagColour", () => {
    it("leaves a colour that is already legible alone", () => {
        // Nothing is gained by touching these, and a team's colour is theirs.
        for (const hex of ["#ffffff", "#ff0000", "#ffff00", "#00ff00"]) {
            expect(tagColour(hex)).toBe(hex);
        }
    });

    it("lifts anything too dark to read on a black panel", () => {
        /* The reported problem: tag colours are user-chosen and every surface
         * here is #000, so nothing stopped someone picking black and vanishing
         * behind a "#" that still rendered. */
        for (const hex of ["#000000", "#000080", "#101010", "#003300"]) {
            const lifted = tagColour(hex)!;

            expect(lifted).not.toBe(hex);
            expect(contrastOnBlack(lifted)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it("keeps the hue, so a team's colour stays theirs", () => {
        // Navy comes back lighter, not grey and not some other colour.
        const lifted = new AppColor(tagColour("#000080")!).toHsl();

        expect(lifted.h).toBe(240);
        expect(lifted.s).toBe(100);
    });

    it("turns black into a grey rather than inventing a hue", () => {
        const lifted = new AppColor(tagColour("#000000")!).toHsl();

        // Black has no hue to preserve; a saturated result would be a fiction.
        expect(lifted.s).toBe(0);
    });

    it("falls through to the CSS default when there is no usable colour", () => {
        expect(tagColour(null)).toBeNull();
        expect(tagColour(undefined)).toBeNull();
        expect(tagColour("")).toBeNull();
        expect(tagColour("not a colour")).toBeNull();
    });

    it("returns the same answer for the same input", () => {
        // Memoised - this runs on every pixel hover.
        expect(tagColour("#000080")).toBe(tagColour("#000080"));
    });
});
