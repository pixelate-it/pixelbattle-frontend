import { describe, it, expect, afterEach, vi } from "vitest";
import { detectLocale } from "./i18n";

function stubLanguages(languages: string[]) {
    vi.stubGlobal("navigator", {
        languages,
        language: languages[0]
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
