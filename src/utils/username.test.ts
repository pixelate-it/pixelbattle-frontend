import { describe, it, expect } from "vitest";
import { USERNAME_PATTERN } from "./username";

describe("USERNAME_PATTERN", () => {
    it.each(["nickname", "Nick_Name-123", "user.name", "a", "123"])(
        "accepts %s",
        (value) => {
            expect(USERNAME_PATTERN.test(value)).toBe(true);
        }
    );

    it.each([
        "",
        "user name",
        "user@name",
        "пользователь",
        "user/name",
        "user#name"
    ])("rejects %s", (value) => {
        expect(USERNAME_PATTERN.test(value)).toBe(false);
    });
});
