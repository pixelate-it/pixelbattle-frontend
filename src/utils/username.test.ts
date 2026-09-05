import { describe, it, expect } from "vitest";
import {
    USERNAME_MAX_LENGTH,
    USERNAME_PATTERN,
    validateUsername,
} from "./username";

describe("USERNAME_PATTERN", () => {
    it.each(["nickname", "Nick_Name-123", "user.name", "a", "123"])(
        "accepts %s",
        (value) => {
            expect(USERNAME_PATTERN.test(value)).toBe(true);
        },
    );

    it.each([
        "",
        "user name",
        "user@name",
        "пользователь",
        "user/name",
        "user#name",
    ])("rejects %s", (value) => {
        expect(USERNAME_PATTERN.test(value)).toBe(false);
    });
});

describe("validateUsername", () => {
    it.each([
        "abc",
        "Nick_Name-123",
        "user.name",
        "a".repeat(USERNAME_MAX_LENGTH),
    ])("accepts %s", (value) => {
        expect(validateUsername(value)).toBe(null);
    });

    it("rejects names that are too short", () => {
        // The pattern alone would accept these - the length bound is what
        // keeps the client in step with the backend's JSON schema.
        expect(validateUsername("")).toBe("profile.at_least_3_characters");
        expect(validateUsername("ab")).toBe("profile.at_least_3_characters");
    });

    it("rejects names that are too long", () => {
        expect(validateUsername("a".repeat(USERNAME_MAX_LENGTH + 1))).toBe(
            "profile.at_most_16_characters",
        );
    });

    it("rejects disallowed characters", () => {
        expect(validateUsername("user name")).toBe(
            "profile.latin_letters_digits_dot_dash_and_underscore_only",
        );
        expect(validateUsername("пользователь")).toBe(
            "profile.latin_letters_digits_dot_dash_and_underscore_only",
        );
    });
});
