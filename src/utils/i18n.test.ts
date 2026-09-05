import { describe, it, expect, afterEach, vi } from "vitest";
import {
    detectLocale,
    resolveKey,
    flattenKeys,
    RUSSIAN_SPHERE,
    type Catalog,
} from "./i18n";
import ru from "@locales/ru.json";
import en from "@locales/en.json";

function stubLanguages(languages: string[]) {
    vi.stubGlobal("navigator", {
        languages,
        language: languages[0],
    });
}

describe("detectLocale", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("returns ru for a Russian browser", () => {
        stubLanguages(["ru-RU", "ru"]);
        expect(detectLocale()).toBe("ru");
    });

    it("returns ru for Belarusian, since its speakers overwhelmingly understand Russian", () => {
        stubLanguages(["be-BY"]);
        expect(detectLocale()).toBe("ru");
    });

    it("returns ru for Ukrainian, since its speakers overwhelmingly understand Russian", () => {
        stubLanguages(["uk-UA"]);
        expect(detectLocale()).toBe("ru");
    });

    it("returns en for an English browser", () => {
        stubLanguages(["en-US", "en"]);
        expect(detectLocale()).toBe("en");
    });

    it("falls back to en for unsupported languages", () => {
        stubLanguages(["fr-FR", "fr"]);
        expect(detectLocale()).toBe("en");
    });

    it("picks the first matching language in preference order", () => {
        stubLanguages(["fr-FR", "uk-UA", "en-US"]);
        expect(detectLocale()).toBe("ru");
    });

    it("falls back to navigator.language when navigator.languages is empty", () => {
        vi.stubGlobal("navigator", { languages: [], language: "uk-UA" });
        expect(detectLocale()).toBe("ru");
    });
});

describe("resolveKey", () => {
    const catalog: Catalog = {
        about: { section_title: "О проекте" },
    };

    it("resolves a dot-namespaced path to its leaf string", () => {
        expect(resolveKey(catalog, "about.section_title")).toBe("О проекте");
    });

    it("returns undefined for a missing path", () => {
        expect(resolveKey(catalog, "about.missing")).toBeUndefined();
    });

    it("returns undefined for a legacy Russian-sentence key, so t() falls through", () => {
        expect(resolveKey(catalog, "О проекте")).toBeUndefined();
    });

    it("returns undefined for a null catalog (not yet loaded)", () => {
        expect(resolveKey(null, "about.section_title")).toBeUndefined();
    });
});

describe("locale catalogs (@locales)", () => {
    /* RUSSIAN_SPHERE is a copy of ru.json's $meta.aliases - reading the catalog
     * directly would pull all 36 kB of it into the eager bundle, since Rollup
     * inlines a module that is both statically and dynamically imported. The
     * copy is only safe while this holds. */
    it("keep RUSSIAN_SPHERE in step with ru.json's $meta.aliases", () => {
        expect([...RUSSIAN_SPHERE].sort()).toEqual(
            ["ru", ...ru.$meta.aliases].sort(),
        );
    });

    it("keep the same set of dot-paths across ru and en", () => {
        const ruKeys = flattenKeys(ru).sort();
        const enKeys = flattenKeys(en).sort();

        expect(enKeys).toEqual(ruKeys);
    });
});
