import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useLocaleStore, t, loaders } from "./locale";
import { bus } from "@utils/events";
import { ClientNotificationMap } from "@utils/notificationMap";

describe("t", () => {
    beforeEach(() => {
        useLocaleStore.setState({ locale: "ru", dict: null });
    });

    it("returns the Russian source text unchanged for the ru locale", () => {
        expect(t("Привет")).toBe("Привет");
    });

    it("looks up the dictionary for a translated locale", () => {
        useLocaleStore.setState({ locale: "en", dict: { Привет: "Hello" } });
        expect(t("Привет")).toBe("Hello");
    });

    it("falls back to the source text when the dictionary hasn't loaded yet", () => {
        useLocaleStore.setState({ locale: "en", dict: null });
        expect(t("Привет")).toBe("Привет");
    });

    it("falls back to the source text when a key is missing from the dictionary", () => {
        useLocaleStore.setState({ locale: "en", dict: {} });
        expect(t("Привет")).toBe("Привет");
    });

    it("interpolates {{vars}} after a dictionary lookup", () => {
        useLocaleStore.setState({
            locale: "en",
            dict: { "Осталось {{n}} сек": "{{n}} sec left" }
        });
        expect(t("Осталось {{n}} сек", { n: 5 })).toBe("5 sec left");
    });

    it("interpolates {{vars}} on the untranslated ru source text too", () => {
        expect(t("Осталось {{n}} сек", { n: 5 })).toBe("Осталось 5 сек");
    });
});

describe("setLocale", () => {
    const realEnLoader = loaders.en;

    beforeEach(() => {
        useLocaleStore.setState({ locale: "ru", dict: null });
        // Simulates the real failure mode: a chunk that 404s (a stale tab
        // after a redeploy) or never arrives at all (offline). Substituting
        // the loader directly, rather than mocking the dynamic import,
        // sidesteps Vite's own caching of a mocked import - which does not
        // replay a rejection identically on a second call to the same
        // specifier.
        loaders.en = () => Promise.reject(new Error("network error"));
    });

    afterEach(() => {
        loaders.en = realEnLoader;
    });

    /* Before this, `set({ locale, dict: null })` ran unconditionally up
     * front - a failed load left `locale` pointed at "en" with `dict` stuck
     * at null forever, and t()'s `!dict ? key : ...` kept silently returning
     * the Russian source text under a locale claiming to be English. */
    it("rolls back to the previous locale when the dictionary fails to load, and notifies", async () => {
        const notifications: unknown[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        await useLocaleStore.getState().setLocale("en");

        expect(useLocaleStore.getState()).toMatchObject({
            locale: "ru",
            dict: null,
        });
        expect(notifications).toEqual([
            { ...ClientNotificationMap.LocaleLoadFailed, type: "error" },
        ]);
    });

    /* Not just the locale field - a dict that had genuinely loaded earlier
     * (picking "en" again after it was already active) must survive a
     * failed re-fetch too, rather than being wiped to null under a locale
     * that still reads as "en". */
    it("keeps the previous dictionary too, not just the previous locale", async () => {
        useLocaleStore.setState({ locale: "en", dict: { Привет: "Hello" } });

        await useLocaleStore.getState().setLocale("en");

        expect(useLocaleStore.getState()).toMatchObject({
            locale: "en",
            dict: { Привет: "Hello" },
        });
    });

    /* onRehydrateStorage calls this without a .catch, so a rejection here
     * would have gone unhandled at startup. */
    it("never rejects, even when the dictionary fails to load", async () => {
        await expect(
            useLocaleStore.getState().setLocale("en"),
        ).resolves.toBeUndefined();
    });
});
