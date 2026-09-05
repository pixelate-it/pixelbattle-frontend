import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { detectLocale, resolveKey, type Locale, type Catalog } from "@utils";
import { ClientNotificationMap } from "@utils/notificationMap";
import { bus } from "@utils/events";

type Dictionary = Record<string, string>;

// Legacy scheme: Russian is the source language the app is written in, so
// a Russian call site needs no dictionary - only English is code-split and
// fetched when selected. All UI copy has moved to the @locales domain
// catalogs below; the handful of keys still here are the ones that can't
// move - t(mode.name)/t(mode.description) resolve game-mode manifests that
// live in the pixelbattle-shared submodule, itself consumed by the backend
// too, so the Russian text IS the wire format, not just a translation key.
// New code should use dot-namespaced keys instead of adding here.
//
// Exported (mutable) so a test can substitute a rejecting loader for one
// locale without fighting Vite's own caching of a mocked dynamic import,
// which does not replay a rejection the same way twice.
export const loaders: Partial<
    Record<Locale, () => Promise<{ default: Dictionary }>>
> = {
    en: () => import("../locales/en.json")
};

// New scheme: every locale, including ru, is code-split from the pixelbattle-i18n
// submodule and loaded the same way - dot-namespaced keys are resolved
// against these catalogs first, falling back to the legacy dict above.
export const catalogLoaders: Record<
    Locale,
    () => Promise<{ default: Catalog }>
> = {
    ru: () => import("@locales/ru.json"),
    en: () => import("@locales/en.json")
};

interface LocaleState {
    locale: Locale;
    dict: Dictionary | null;
    catalog: Catalog | null;
    setLocale: (locale: Locale) => Promise<void>;
}

export const useLocaleStore = create<LocaleState>()(
    persist(
        (set, get) => ({
            locale: detectLocale(),
            dict: null,
            catalog: null,

            setLocale: async (locale) => {
                const previous = get();
                set({ locale, dict: null, catalog: null });

                try {
                    const [dictResult, catalogResult] = await Promise.all([
                        loaders[locale]?.(),
                        catalogLoaders[locale]()
                    ]);

                    if (get().locale === locale)
                        set({
                            dict: dictResult?.default ?? null,
                            catalog: catalogResult.default
                        });
                } catch (err) {
                    /* Rolled back rather than left pointed at a dictionary
                     * that never arrived - t()'s `!dict ? key : ...` would
                     * otherwise keep silently serving the Russian source text
                     * under a locale claiming to be something else, with
                     * nothing on screen saying why. */
                    if (get().locale === locale)
                        set({
                            locale: previous.locale,
                            dict: previous.dict,
                            catalog: previous.catalog
                        });

                    bus.emit("ui:notify", {
                        ...ClientNotificationMap.LocaleLoadFailed,
                        type: "error",
                    });
                }
            }
        }),
        {
            name: "locale",
            version: 0,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({ locale: state.locale }),
            onRehydrateStorage: () => (state) => {
                state?.setLocale(state.locale);
            }
        }
    )
);

document.documentElement.lang = useLocaleStore.getState().locale;
useLocaleStore.subscribe((state) => {
    document.documentElement.lang = state.locale;
});

export function t(key: string, vars?: Record<string, string | number>) {
    const { locale, dict, catalog } = useLocaleStore.getState();

    // Dot-namespaced keys resolve against the new @locales catalog first;
    // a legacy Russian-sentence key never matches a catalog path, so it
    // falls through to the old flat dict (en only) and then the key itself.
    let text =
        resolveKey(catalog, key) ??
        (locale === "ru" || !dict ? key : (dict[key] ?? key));

    if (vars) {
        for (const [name, value] of Object.entries(vars)) {
            text = text.replaceAll(`{{${name}}}`, String(value));
        }
    }

    return text;
}
