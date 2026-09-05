import ruCatalog from "@locales/ru.json";

// A locale catalog from @locales/*.json: domains nest arbitrarily deep,
// leaves are the translated strings. $meta (bcp47 tag, alias tags, etc.)
// is not a domain and is skipped by both helpers below - string[] only
// ever appears inside it (e.g. $meta.aliases).
export type Catalog = { [key: string]: string | string[] | Catalog };

// One entry per locale JSON file under the i18n submodule (@locales) -
// adding a translation there is enough on its own, nothing here needs
// touching. Loaders stay lazy (import.meta.glob's default), so a locale
// nobody selected never ships its catalog to the client.
const catalogModules = import.meta.glob<{ default: Catalog }>(
    "@locales/*.json",
);

export const catalogLoaders: Record<
    string,
    () => Promise<{ default: Catalog }>
> = Object.fromEntries(
    Object.entries(catalogModules).map(([path, load]) => [
        path.match(/([^/]+)\.json$/)![1],
        load,
    ]),
);

// "ru" first - it's the source language everything else is translated from
// - then the rest alphabetically. Order only matters to the settings button
// that cycles through SUPPORTED_LOCALES.
export const SUPPORTED_LOCALES = Object.keys(catalogLoaders).sort((a, b) => {
    if (a === "ru") return -1;
    if (b === "ru") return 1;
    return a.localeCompare(b);
});

export type Locale = string;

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

// $meta.bcp47 per locale, filled in as each catalog loads (registerBcp47,
// called from stores/locale.ts). dateLocale() (relativeTime.ts) reads this
// instead of importing the Zustand store directly, which would cycle back
// through @utils to get here in the first place. Falls back to the locale's
// own code before the catalog has loaded, or if it doesn't set the field -
// itself a valid, if less region-specific, BCP-47 tag.
export const bcp47Tags = new Map<string, string>();

export function registerBcp47(locale: Locale, catalog: Catalog): void {
    bcp47Tags.set(locale, resolveKey(catalog, "$meta.bcp47") ?? locale);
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
        if (SUPPORTED_LOCALES.includes(primary)) return primary;
    }

    return "en";
}
