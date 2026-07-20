import { describe, it, expect, beforeEach } from "vitest";
import { useLocaleStore, t } from "./locale";

describe("t", () => {
    beforeEach(() => {
        useLocaleStore.setState({ locale: "ru", dict: null });
    });

    it("returns the Russian source text unchanged for the ru locale", () => {
        expect(t("Привет")).toBe("Привет");
    });

    it("looks up the dictionary for a translated locale", () => {
        useLocaleStore.setState({ locale: "en", dict: { Привет: "Hello" } });
        expect(t("Привет")).toBe("Hello");
    });

    it("falls back to the source text when the dictionary hasn't loaded yet", () => {
        useLocaleStore.setState({ locale: "en", dict: null });
        expect(t("Привет")).toBe("Привет");
    });

    it("falls back to the source text when a key is missing from the dictionary", () => {
        useLocaleStore.setState({ locale: "en", dict: {} });
        expect(t("Привет")).toBe("Привет");
    });

    it("interpolates {{vars}} after a dictionary lookup", () => {
        useLocaleStore.setState({
            locale: "en",
            dict: { "Осталось {{n}} сек": "{{n}} sec left" }
        });
        expect(t("Осталось {{n}} сек", { n: 5 })).toBe("5 sec left");
    });

    it("interpolates {{vars}} on the untranslated ru source text too", () => {
        expect(t("Осталось {{n}} сек", { n: 5 })).toBe("Осталось 5 сек");
    });
});
