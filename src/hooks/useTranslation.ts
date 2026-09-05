import { useLocaleStore, t } from "@stores";

export function useTranslation() {
    // Subscribing forces a re-render when locale/catalog change so `t()`
    // (which reads fresh state internally) reflects the current language.
    const locale = useLocaleStore((state) => state.locale);
    useLocaleStore((state) => state.catalog);

    const setLocale = useLocaleStore((state) => state.setLocale);

    return { t, locale, setLocale };
}
