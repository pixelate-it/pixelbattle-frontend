import { describe, it, expect } from "vitest";
import { draftValue, settleDraft } from "./numericField";

// The bounds from the long-press picker delay, which is where this was
// reported: with clamp-on-keystroke the only reachable values were 100 and
// 600, whatever the user typed.
const bounds = { min: 100, max: 600 };

describe("draftValue", () => {
    it("commits a draft that is already in range", () => {
        expect(draftValue("250", bounds)).toBe(250);
        expect(draftValue("100", bounds)).toBe(100);
        expect(draftValue("600", bounds)).toBe(600);
    });

    it("holds back a draft on its way past a bound instead of clamping it", () => {
        // Typing "250" from empty passes through "2" and "25", both below the
        // minimum. Clamping either one is what used to rewrite the box.
        expect(draftValue("2", bounds)).toBeNull();
        expect(draftValue("25", bounds)).toBeNull();
        expect(draftValue("250", bounds)).toBe(250);
    });

    it("holds back a draft above the maximum", () => {
        // "1001" is what "100" plus a keystroke produces - the exact input
        // that used to snap the field to 600.
        expect(draftValue("1001", bounds)).toBeNull();
    });

    it("treats an empty or unparseable box as nothing to commit", () => {
        expect(draftValue("", bounds)).toBeNull();
        expect(draftValue("   ", bounds)).toBeNull();
        expect(draftValue("abc", bounds)).toBeNull();
        // A number input can hand back a lone sign or exponent mid-typing.
        expect(draftValue("-", bounds)).toBeNull();
        expect(draftValue("1e", bounds)).toBeNull();
    });

    it("is unbounded when no bounds are given", () => {
        expect(draftValue("-9000")).toBe(-9000);
        expect(draftValue("0")).toBe(0);
    });
});

describe("settleDraft", () => {
    it("clamps a finished entry into range", () => {
        expect(settleDraft("2", 250, bounds)).toBe(100);
        expect(settleDraft("9999", 250, bounds)).toBe(600);
    });

    it("keeps an in-range entry as typed", () => {
        expect(settleDraft("250", 100, bounds)).toBe(250);
    });

    it("falls back to the committed value rather than snapping to a bound", () => {
        // Clearing the box and clicking away is not a request for the minimum.
        expect(settleDraft("", 250, bounds)).toBe(250);
        expect(settleDraft("   ", 250, bounds)).toBe(250);
        expect(settleDraft("abc", 250, bounds)).toBe(250);
    });
});
