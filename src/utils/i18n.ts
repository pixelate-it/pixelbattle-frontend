import ruCatalog from "@locales/ru.json";

export const SUPPORTED_LOCALES = ["ru", "en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

// A locale catalog from @locales/*.json: domains nest arbitrarily deep,
// leaves are the translated strings. $meta (date format, alias tags, etc.)
// is not a domain and is skipped by both helpers below - string[] only
// ever appears inside it (e.g. $meta.aliases).
export type Catalog = { [key: string]: string | string[] | Catalog };

export function resolveKey(
    catalog: Catalog | null,
    key: string,
): string | undefined {
    let node: Catalog[string] | undefined = catalog ?? undefined;

    for (const part of key.split(".")) {
        if (typeof node !== "object" || Array.isArray(node)) return undefined;
        node = node[part];
    }

    return typeof node === "string" ? node : undefined;
}

export function flattenKeys(catalog: Catalog, prefix = ""): string[] {
    return Object.entries(catalog).flatMap(([key, value]) => {
        if (key === "$meta") return [];

        const path = prefix ? `${prefix}.${key}` : key;

        if (typeof value === "string") return [path];
        if (Array.isArray(value)) return [];

        return flattenKeys(value, path);
    });
}

// Languages whose speakers are overwhelmingly more likely to understand
// Russian than English - default them to "ru" instead of the "en" fallback.
// The alias list (currently be, uk) lives in ru.json's $meta over there
// rather than here, so it's maintained alongside the language it describes.
const RUSSIAN_SPHERE = new Set(["ru", ...ruCatalog.$meta.aliases]);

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
