import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
    detectLocale,
    resolveKey,
    catalogLoaders,
    registerBcp47,
    SOURCE_LOCALE,
    type Locale,
    type Catalog,
} from "@utils";
import { ClientNotificationMap } from "@utils/notificationMap";
import { bus } from "@utils/events";
import { config } from "@config";

// catalogLoaders (every locale, including ru, code-split from the
// pixelbattle-i18n submodule) lives in @utils/i18n, discovered via
// import.meta.glob - re-exported from there so a test can still substitute
// a rejecting loader for one locale without fighting Vite's own caching of
// a mocked dynamic import, which does not replay a rejection the same way
// twice.
export { catalogLoaders };

/**
 * Every catalog that has loaded successfully this session.
 *
 * A pool to fall back on, not a cache - nothing reads it on the way *to* a
 * catalog, and the bundler already dedupes the dynamic import. What it is for
 * is the failure path: the fallback used to be the selection being replaced,
 * and `previous.catalog` is null on the very first load, which is precisely
 * when a failure has nothing else on screen to fall back to.
 */
const loaded = new Map<Locale, Catalog>();

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetches a locale's catalog, retrying a failure a few times.
 *
 * Every way this fails is transient - a request dropped mid-flight, a CDN edge
 * that has not warmed the file, a tab that woke before the network. What is not
 * transient is what one refusal used to cost: no catalog at all, and `t()`
 * falling back to the key for every label on the page until a reload.
 */
async function loadCatalog(locale: Locale): Promise<Catalog> {
    /* Checked rather than called blindly: locales are discovered from the
     * submodule, so a locale persisted by an older build can outlive its own
     * JSON file - and `catalogLoaders[locale]()` on a missing entry is a
     * TypeError, thrown before any of the retries below could mean anything. */
    const load = catalogLoaders[locale];
    if (!load) throw new Error(`no catalog for locale "${locale}"`);

    let failure: unknown;

    for (let attempt = 0; attempt < config.locale.attempts; attempt++) {
        // Before the retry, never before the first try.
        if (attempt) await wait(config.locale.retryDelay * 2 ** (attempt - 1));

        try {
            const { default: catalog } = await load();

            loaded.set(locale, catalog);
            return catalog;
        } catch (err) {
            failure = err;
        }
    }

    throw failure;
}

/**
 * The best catalog available to stand in for one that would not load.
 *
 * In order: the selection being replaced, if it had one; anything else that has
 * loaded this session; the source language, fetched if need be. That last step
 * is the one that matters on a first load, where the first two are empty by
 * definition - an English tab whose `en.json` 404s after a redeploy then reads
 * as Russian, which is the language the keys are written in and a great deal
 * more use than the keys themselves.
 *
 * `null` when even that fails, which leaves the caller nothing to do but say so.
 */
async function fallbackCatalog(
    previous: { locale: Locale; catalog: Catalog | null },
    failed: Locale,
): Promise<{ locale: Locale; catalog: Catalog } | null> {
    if (previous.catalog)
        return { locale: previous.locale, catalog: previous.catalog };

    for (const [locale, catalog] of loaded)
        if (locale !== failed) return { locale, catalog };

    if (failed === SOURCE_LOCALE) return null;

    try {
        const catalog = await loadCatalog(SOURCE_LOCALE);

        // The locale is genuinely changing, so its date formatting has to come
        // with it - nothing else on this path calls this.
        registerBcp47(SOURCE_LOCALE, catalog);

        return { locale: SOURCE_LOCALE, catalog };
    } catch {
        return null;
    }
}

interface LocaleState {
    locale: Locale;
    catalog: Catalog | null;
    setLocale: (locale: Locale) => Promise<void>;
}

export const useLocaleStore = create<LocaleState>()(
    persist(
        (set, get) => ({
            locale: detectLocale(),
            catalog: null,

            setLocale: async (locale) => {
                const previous = get();
                set({ locale, catalog: null });

                try {
                    const catalog = await loadCatalog(locale);

                    registerBcp47(locale, catalog);
                    if (get().locale === locale) set({ catalog });
                } catch (err) {
                    /* Someone has asked for a different locale in the meantime;
                     * that request owns the state now. */
                    if (get().locale !== locale) return;

                    /* Rolled back rather than left pointed at a catalog that
                     * never arrived - t()'s `?? key` fallback would otherwise
                     * keep silently serving raw dot-keys under a locale
                     * claiming to be something else, with nothing on screen
                     * saying why.
                     *
                     * Onto a catalog actually in hand, though, and not merely
                     * onto the locale that was selected before: on the first
                     * load nothing has loaded yet, so the rollback landed on a
                     * locale in exactly the same state as the one that just
                     * failed - dot-keys everywhere, permanently, behind a
                     * single toast. */
                    const spare = await fallbackCatalog(previous, locale);

                    set(spare ?? { locale: previous.locale });

                    bus.emit("ui:notify", {
                        ...ClientNotificationMap.LocaleLoadFailed,
                        type: "error",
                    });
                }
            },
        }),
        {
            name: "locale",
            version: 0,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({ locale: state.locale }),
            onRehydrateStorage: () => (state) => {
                state?.setLocale(state.locale);
            },
        },
    ),
);

document.documentElement.lang = useLocaleStore.getState().locale;
useLocaleStore.subscribe((state) => {
    document.documentElement.lang = state.locale;
});

export function t(key: string, vars?: Record<string, string | number>) {
    const { catalog } = useLocaleStore.getState();

    let text = resolveKey(catalog, key) ?? key;

    if (vars) {
        for (const [name, value] of Object.entries(vars)) {
            text = text.replaceAll(`{{${name}}}`, String(value));
        }
    }

    return text;
}
