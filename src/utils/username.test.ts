import { describe, it, expect } from "vitest";
import { USERNAME_PATTERN, validateUsername } from "./username";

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
    it.each(["abc", "Nick_Name-123", "user.name", "a".repeat(32)])(
        "accepts %s",
        (value) => {
            expect(validateUsername(value)).toBe(null);
        },
    );

    it("rejects names that are too short", () => {
        // The pattern alone would accept these - the length bound is what
        // keeps the client in step with the backend's JSON schema.
        expect(validateUsername("")).toBe("Минимум 3 символа");
        expect(validateUsername("ab")).toBe("Минимум 3 символа");
    });

    it("rejects names that are too long", () => {
        expect(validateUsername("a".repeat(33))).toBe("Максимум 32 символа");
    });

    it("rejects disallowed characters", () => {
        expect(validateUsername("user name")).toBe(
            "Только латиница, цифры, точка, дефис и подчёркивание",
        );
        expect(validateUsername("пользователь")).toBe(
            "Только латиница, цифры, точка, дефис и подчёркивание",
        );
    });
});
