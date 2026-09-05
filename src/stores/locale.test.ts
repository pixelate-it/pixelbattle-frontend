import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useLocaleStore, t, catalogLoaders } from "./locale";
import { bus } from "@utils/events";
import { ClientNotificationMap } from "@utils/notificationMap";
import { config } from "@config";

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
            catalog: { greeting: { hello: "Hello" } },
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
            catalog: { countdown: { seconds_left: "{{n}} sec left" } },
        });
        expect(t("countdown.seconds_left", { n: 5 })).toBe("5 sec left");
    });

    it("interpolates {{vars}} on the fallback key too", () => {
        expect(t("Осталось {{n}} сек", { n: 5 })).toBe("Осталось 5 сек");
    });
});

describe("setLocale", () => {
    const realEnLoader = catalogLoaders.en;

    /* Fake timers because the retry waits out a doubling backoff, which is
     * seconds of real time to sit through per test. */
    beforeEach(() => {
        vi.useFakeTimers();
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
        vi.useRealTimers();
        catalogLoaders.en = realEnLoader;
    });

    /** Runs a setLocale to completion, backoff and all. */
    async function settle(pending: Promise<void>) {
        await vi.runAllTimersAsync();
        return pending;
    }

    /* Every way a catalog fetch fails is transient - a dropped request, a cold
     * CDN edge, a tab that woke before the network. Giving up on the first
     * refusal was not: it left the page with no catalog at all. */
    it("retries a failed catalog fetch before giving up on it", async () => {
        const notifications: unknown[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        let attempts = 0;
        catalogLoaders.en = () => {
            attempts++;

            return attempts < config.locale.attempts
                ? Promise.reject(new Error("network error"))
                : Promise.resolve({ default: { greeting: { hello: "Hi" } } });
        };

        await settle(useLocaleStore.getState().setLocale("en"));

        expect(attempts).toBe(config.locale.attempts);
        expect(useLocaleStore.getState()).toMatchObject({
            locale: "en",
            catalog: { greeting: { hello: "Hi" } },
        });
        expect(notifications).toEqual([]);
    });

    /* The rollback used to be to the *previous selection*, whose catalog is
     * null on a first load - so a locale that would not load left every label
     * on the page as a raw dot-path, permanently, behind one toast. The source
     * language is the language the keys are written in, and a great deal more
     * use than the keys. */
    it("falls back to the source language when a catalog will not load, and notifies", async () => {
        const notifications: unknown[] = [];
        bus.on("ui:notify", (n) => notifications.push(n));

        await settle(useLocaleStore.getState().setLocale("en"));

        const state = useLocaleStore.getState();

        expect(state.locale).toBe("ru");
        expect(state.catalog).not.toBeNull();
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
            catalog: { greeting: { hello: "Hello" } },
        });

        await settle(useLocaleStore.getState().setLocale("en"));

        expect(useLocaleStore.getState()).toMatchObject({
            locale: "en",
            catalog: { greeting: { hello: "Hello" } },
        });
    });

    /* onRehydrateStorage calls this without a .catch, so a rejection here
     * would have gone unhandled at startup. */
    it("never rejects, even when the catalog fails to load", async () => {
        await expect(
            settle(useLocaleStore.getState().setLocale("en")),
        ).resolves.toBeUndefined();
    });
});
