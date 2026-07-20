export const SUPPORTED_LOCALES = ["ru", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

// Languages whose speakers are overwhelmingly more likely to understand
// Russian than English - default them to "ru" instead of the "en" fallback.
const RUSSIAN_SPHERE = new Set(["ru", "be", "uk"]);

export function detectLocale(): Locale {
    const candidates = navigator.languages?.length
        ? navigator.languages
        : [navigator.language];

    for (const tag of candidates) {
        const primary = tag.toLowerCase().split("-")[0];

        if (RUSSIAN_SPHERE.has(primary)) return "ru";
        if (primary === "en") return "en";
    }

    return "en";
}
