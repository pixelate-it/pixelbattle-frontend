import { describe, expect, it } from "vitest";
import { isValidTagName, TAG_NAME_MAX_LENGTH } from "./tag";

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
