import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { detectLocale, resolveKey, type Locale, type Catalog } from "@utils";
import { ClientNotificationMap } from "@utils/notificationMap";
import { bus } from "@utils/events";

// Every locale, including ru, is code-split from the pixelbattle-i18n
// submodule and loaded the same way - dot-namespaced keys are resolved
// against these catalogs.
//
// Exported (mutable) so a test can substitute a rejecting loader for one
// locale without fighting Vite's own caching of a mocked dynamic import,
// which does not replay a rejection the same way twice.
export const catalogLoaders: Record<
    Locale,
    () => Promise<{ default: Catalog }>
> = {
    ru: () => import("@locales/ru.json"),
    en: () => import("@locales/en.json")
};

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
                    const { default: catalog } = await catalogLoaders[locale]();

                    if (get().locale === locale) set({ catalog });
                } catch (err) {
                    /* Rolled back rather than left pointed at a catalog that
                     * never arrived - t()'s `?? key` fallback would otherwise
                     * keep silently serving raw dot-keys under a locale
                     * claiming to be something else, with nothing on screen
                     * saying why. */
                    if (get().locale === locale)
                        set({
                            locale: previous.locale,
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
    const { catalog } = useLocaleStore.getState();

    let text = resolveKey(catalog, key) ?? key;

    if (vars) {
        for (const [name, value] of Object.entries(vars)) {
            text = text.replaceAll(`{{${name}}}`, String(value));
        }
    }

    return text;
}
