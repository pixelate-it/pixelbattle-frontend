import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { detectLocale, type Locale } from "@utils";

type Dictionary = Record<string, string>;

// Russian is the source language the app is written in, so it needs no
// dictionary. Other locales are code-split and only fetched when selected,
// off the main thread's critical path.
const loaders: Partial<Record<Locale, () => Promise<{ default: Dictionary }>>> =
    {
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
                set({ locale, dict: null });

                const loader = loaders[locale];
                if (!loader) return;

                const { default: dict } = await loader();

                if (get().locale === locale) set({ dict });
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
