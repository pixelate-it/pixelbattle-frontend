import { describe, it, expect } from "vitest";
import { loginProvider } from "./Login";

describe("loginProvider", () => {
    const only =
        (...enabled: string[]) =>
        (feature: string) =>
            enabled.includes(feature);

    it("prefers Discord when it is configured", () => {
        expect(loginProvider(only("auth.github", "auth.discord"))).toBe(
            "discord",
        );
    });

    it("picks the first configured provider without Discord", () => {
        expect(loginProvider(only("auth.github", "auth.twitch"))).toBe(
            "twitch",
        );
    });

    it("falls back to Discord when none is reported", () => {
        expect(loginProvider(only())).toBe("discord");
    });
});
