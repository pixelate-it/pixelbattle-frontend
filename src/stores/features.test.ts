import { describe, it, expect, beforeEach, vi } from "vitest";
import { AppFetch } from "@classes/AppFetch";
import { UserRole } from "@interfaces";
import { loginProvider, canOpenAdmin, useFeaturesStore } from "./features";

describe("useFeaturesStore", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        useFeaturesStore.setState({ features: null });
    });

    it("keeps legacy login but never assumes staff tools exist", () => {
        const { has } = useFeaturesStore.getState();
        expect(loginProvider(has)).toBe("discord");
        expect(has("moderation.flagged")).toBe(false);
    });

    it("keeps game administration independent from read-only staff tools", () => {
        expect(canOpenAdmin(undefined, true)).toBe(false);
        expect(canOpenAdmin(UserRole.User, true)).toBe(false);
        expect(canOpenAdmin(UserRole.Admin, false)).toBe(true);
        for (const role of [UserRole.Academy, UserRole.Moderator]) {
            expect(canOpenAdmin(role, false)).toBe(false);
            expect(canOpenAdmin(role, true)).toBe(true);
        }
    });

    it("drops a stale staff feature without losing the configured login", async () => {
        vi.spyOn(AppFetch, "features").mockResolvedValue([
            "auth.github",
            "moderation.flagged",
        ]);
        await useFeaturesStore.getState().fetch();
        const { has, disableFlagged } = useFeaturesStore.getState();
        expect(has("moderation.flagged")).toBe(true);
        disableFlagged();
        expect(has("moderation.flagged")).toBe(false);
        expect(loginProvider(has)).toBe("github");
    });

    it("answers from what the backend reported once it has", async () => {
        vi.spyOn(AppFetch, "features").mockResolvedValue(["auth.discord"]);

        await useFeaturesStore.getState().fetch();

        const { has } = useFeaturesStore.getState();
        expect(has("auth.discord")).toBe(true);
        expect(has("auth.github")).toBe(false);
    });

    it("stays unknown when the backend would not say", async () => {
        vi.spyOn(AppFetch, "features").mockResolvedValue(null);

        await useFeaturesStore.getState().fetch();

        expect(useFeaturesStore.getState().features).toBeNull();
        expect(useFeaturesStore.getState().has("auth.google")).toBe(true);
    });

    it("sends one request however many callers ask at once", async () => {
        const spy = vi
            .spyOn(AppFetch, "features")
            .mockResolvedValue(["auth.discord"]);

        await Promise.all([
            useFeaturesStore.getState().fetch(),
            useFeaturesStore.getState().fetch(),
        ]);
        await useFeaturesStore.getState().fetch();

        expect(spy).toHaveBeenCalledTimes(1);
    });
});
