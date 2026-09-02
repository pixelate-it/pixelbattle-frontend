import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { detectLocale, type Locale } from "@utils";
import { ClientNotificationMap } from "@utils/notificationMap";
import { bus } from "@utils/events";

type Dictionary = Record<string, string>;

// Russian is the source language the app is written in, so it needs no
// dictionary. Other locales are code-split and only fetched when selected,
// off the main thread's critical path.
//
// Exported (mutable) so a test can substitute a rejecting loader for one
// locale without fighting Vite's own caching of a mocked dynamic import,
// which does not replay a rejection the same way twice.
export const loaders: Partial<
    Record<Locale, () => Promise<{ default: Dictionary }>>
> = {
    en: () => import("../locales/en.json")
};

interface LocaleState {
    locale: Locale;
    dict: Dictionary | null;
    setLocale: (locale: Locale) => Promise<void>;
}

export const useLocaleStore = create<LocaleState>()(
    persist(
        (set, get) => ({
            locale: detectLocale(),
            dict: null,

            setLocale: async (locale) => {
                const previous = get();
                set({ locale, dict: null });

                const loader = loaders[locale];
                if (!loader) return;

                try {
                    const { default: dict } = await loader();

                    if (get().locale === locale) set({ dict });
                } catch (err) {
                    /* Rolled back rather than left pointed at a dictionary
                     * that never arrived - t()'s `!dict ? key : ...` would
                     * otherwise keep silently serving the Russian source text
                     * under a locale claiming to be something else, with
                     * nothing on screen saying why. */
                    if (get().locale === locale)
                        set({ locale: previous.locale, dict: previous.dict });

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
    const { locale, dict } = useLocaleStore.getState();

    let text = locale === "ru" || !dict ? key : (dict[key] ?? key);

    if (vars) {
        for (const [name, value] of Object.entries(vars)) {
            text = text.replaceAll(`{{${name}}}`, String(value));
        }
    }

    return text;
}
