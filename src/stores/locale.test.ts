import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useLocaleStore, t, catalogLoaders } from "./locale";
import { bus } from "@utils/events";
import { ClientNotificationMap } from "@utils/notificationMap";

describe("t", () => {
    beforeEach(() => {
        useLocaleStore.setState({ locale: "ru", catalog: null });
    });

    it("returns the key unchanged when no catalog has loaded yet", () => {
        expect(t("greeting.hello")).toBe("greeting.hello");
    });

    it("resolves a dot-namespaced key against the catalog", () => {
        useLocaleStore.setState({
            locale: "en",
            catalog: { greeting: { hello: "Hello" } }
        });
        expect(t("greeting.hello")).toBe("Hello");
    });

    it("falls back to the key when it's missing from the catalog", () => {
        useLocaleStore.setState({ locale: "en", catalog: {} });
        expect(t("greeting.hello")).toBe("greeting.hello");
    });

    it("interpolates {{vars}} after a catalog lookup", () => {
        useLocaleStore.setState({
            locale: "en",
            catalog: { countdown: { seconds_left: "{{n}} sec left" } }
        });
        expect(t("countdown.seconds_left", { n: 5 })).toBe("5 sec left");
    });

    it("interpolates {{vars}} on the fallback key too", () => {
        expect(t("Осталось {{n}} сек", { n: 5 })).toBe("Осталось 5 сек");
    });
});

describe("setLocale", () => {
    const realEnLoader = catalogLoaders.en;

    beforeEach(() => {
        useLocaleStore.setState({ locale: "ru", catalog: null });
        // Simulates the real failure mode: a chunk that 404s (a stale tab
        // after a redeploy) or never arrives at all (offline). Substituting
        // the loader directly, rather than mocking the dynamic import,
        // sidesteps Vite's own caching of a mocked import - which does not
        // replay a rejection identically on a second call to the same
        // specifier.
        catalogLoaders.en = () => Promise.reject(new Error("network error"));
    });

    afterEach(() => {
        catalogLoaders.en = realEnLoader;
    });

    /* Before this, `set({ locale, catalog: null })` ran unconditionally up
     * front - a failed load left `locale` pointed at "en" with `catalog`
     * stuck at null forever, and t()'s `?? key` fallback kept silently
     * returning raw dot-keys under a locale claiming to be English. */
    it("rolls back to the previous locale when the catalog fails to load, and notifies", async () => {
        const notifications: unknown[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        await useLocaleStore.getState().setLocale("en");

        expect(useLocaleStore.getState()).toMatchObject({
            locale: "ru",
            catalog: null,
        });
        expect(notifications).toEqual([
            { ...ClientNotificationMap.LocaleLoadFailed, type: "error" },
        ]);
    });

    /* Not just the locale field - a catalog that had genuinely loaded
     * earlier (picking "en" again after it was already active) must survive
     * a failed re-fetch too, rather than being wiped to null under a locale
     * that still reads as "en". */
    it("keeps the previous catalog too, not just the previous locale", async () => {
        useLocaleStore.setState({
            locale: "en",
            catalog: { greeting: { hello: "Hello" } }
        });

        await useLocaleStore.getState().setLocale("en");

        expect(useLocaleStore.getState()).toMatchObject({
            locale: "en",
            catalog: { greeting: { hello: "Hello" } },
        });
    });

    /* onRehydrateStorage calls this without a .catch, so a rejection here
     * would have gone unhandled at startup. */
    it("never rejects, even when the catalog fails to load", async () => {
        await expect(
            useLocaleStore.getState().setLocale("en"),
        ).resolves.toBeUndefined();
    });
});
