import { describe, it, expect } from "vitest";
import { fromDateTimeInput, toDateTimeInput } from "./dateTimeInput";

describe("datetime-local conversion", () => {
    /* The pair has to agree with itself whatever zone the suite runs in - a
     * fixed expected string would only be right in one of them, and getting
     * this wrong is wrong by whole hours. */
    it("round-trips a moment to the minute", () => {
        const at = new Date(2026, 7, 1, 10, 16).getTime();

        expect(fromDateTimeInput(toDateTimeInput(at))).toBe(at);
    });

    it("renders local wall-clock time, not UTC", () => {
        const at = new Date(2026, 7, 1, 10, 16).getTime();

        expect(toDateTimeInput(at)).toBe("2026-08-01T10:16");
    });

    it("drops the seconds the control has no room for", () => {
        const at = new Date(2026, 7, 1, 10, 16, 45).getTime();

        expect(toDateTimeInput(at)).toBe("2026-08-01T10:16");
        // ...so the round trip lands on the minute, not the original instant.
        expect(fromDateTimeInput(toDateTimeInput(at))).toBe(at - 45_000);
    });

    /* A datetime-local input reports "" until every field of it is filled, so
     * the empty case is the one that actually arrives mid-typing - and it must
     * not be read as the epoch. */
    it("answers null for a value that names no moment", () => {
        expect(fromDateTimeInput("")).toBe(null);
        expect(fromDateTimeInput("не время")).toBe(null);
    });
});
