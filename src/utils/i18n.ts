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

/**
 * The language the app is written in; every other catalog is a translation of
 * it, and its keys are the ones the code passes to `t()`.
 *
 * Named rather than spelled out at each site because it is a *role*, not a
 * preference: it is what sorts first in the settings cycle, and what a locale
 * whose own catalog will not load degrades to.
 */
export const SOURCE_LOCALE = "ru";

// The source language first, then the rest alphabetically. Order only matters
// to the settings button that cycles through SUPPORTED_LOCALES.
export const SUPPORTED_LOCALES = Object.keys(catalogLoaders).sort((a, b) => {
    if (a === SOURCE_LOCALE) return -1;
    if (b === SOURCE_LOCALE) return 1;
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

/**
 * Languages whose speakers are overwhelmingly more likely to understand Russian
 * than English - defaulted to "ru" instead of the fallback below.
 *
 * The list's home is ru.json's `$meta.aliases`, alongside the language it
 * describes; this is a copy, kept honest by `i18n.test.ts`, which asserts the
 * two agree. Reading it from the catalog directly is what a static
 * `import ru.json` was doing, and a module that is also one of the lazy
 * `catalogLoaders` cannot be half-imported: Rollup inlines it whole into the
 * eager chunk, so 36 kB of Russian shipped to every visitor - including the
 * ones reading in English, who then downloaded their own catalog on top of it.
 */
export const RUSSIAN_SPHERE = new Set([SOURCE_LOCALE, "be", "uk"]);

/**
 * The locale for a browser that asked for nothing this build has.
 *
 * Not the literal "en" it used to be: locales are discovered from the submodule
 * now, so a set without an `en.json` would name a locale with no loader, and
 * `catalogLoaders[locale]()` throws `TypeError: not a function` before anything
 * has a catalog at all.
 */
const FALLBACK_LOCALE =
    (SUPPORTED_LOCALES.includes("en") ? "en" : SUPPORTED_LOCALES[0]) ?? "en";

export function detectLocale(): Locale {
    const candidates = navigator.languages?.length
        ? navigator.languages
        : [navigator.language];

    for (const tag of candidates) {
        const primary = tag.toLowerCase().split("-")[0];

        /* Discovery first, aliases second. The alias table is what to do with a
         * language that has *no* catalog - tested ahead of the discovered set,
         * it would swallow the moment one is added, and a Belarusian or
         * Ukrainian translation would ship, appear in the settings cycle, and
         * never be picked automatically for the audience it was written for. */
        if (SUPPORTED_LOCALES.includes(primary)) return primary;
        if (
            RUSSIAN_SPHERE.has(primary) &&
            SUPPORTED_LOCALES.includes(SOURCE_LOCALE)
        )
            return SOURCE_LOCALE;
    }

    return FALLBACK_LOCALE;
}
