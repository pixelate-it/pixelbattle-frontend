import { describe, it, expect, beforeEach, vi } from "vitest";
import { AppFetch } from "@classes/AppFetch";
import { useFeaturesStore } from "./features";

describe("useFeaturesStore", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        useFeaturesStore.setState({ features: null });
    });

    /* Unknown is not "nothing": an older backend has no /features, and it
       has every feature this build knows of. */
    it("answers yes to everything until the backend has said", () => {
        expect(useFeaturesStore.getState().has("auth.github")).toBe(true);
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
