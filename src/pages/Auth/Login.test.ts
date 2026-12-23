import { describe, it, expect } from "vitest";
import { loginProvider } from "@stores/features";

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

    it("offers no redirect for a spectator-only deployment", () => {
        expect(loginProvider(only())).toBeNull();
    });
});
