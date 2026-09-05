import { bcp47Tags, type Locale } from "./i18n";

/**
 * BCP-47 tag for a UI locale, for the Intl APIs.
 *
 * Reads $meta.bcp47 off that locale's own catalog once it has loaded
 * (bcp47Tags, filled in by stores/locale.ts) and falls back to the bare
 * locale code otherwise - which Intl accepts fine on its own, just without
 * the more specific region variant.
 */
export function dateLocale(locale: Locale): string {
    return bcp47Tags.get(locale) ?? locale;
}

/* Largest unit first would need a reverse scan; going smallest-up lets the loop
 * stop at the first unit the delta does not overflow. */
const DIVISIONS: readonly {
    amount: number;
    unit: Intl.RelativeTimeFormatUnit;
}[] = [
    { amount: 60, unit: "second" },
    { amount: 60, unit: "minute" },
    { amount: 24, unit: "hour" },
    { amount: 7, unit: "day" },
    { amount: 4.34524, unit: "week" },
    { amount: 12, unit: "month" },
    { amount: Infinity, unit: "year" },
];

/* Constructing an Intl formatter is not cheap and this sits on the pixel-hover
 * path, so keep one per locale for the life of the page.
 *
 * Keyed by the BCP-47 tag rather than by the UI locale, because the tag is what
 * the formatter was actually built from and it is not stable across the page's
 * first moments: `dateLocale()` falls back to the bare locale code until that
 * catalog's `$meta.bcp47` has been registered. Keyed by locale, a formatter
 * built in that window - a pixel-info hover, a season date on first paint -
 * would be handed back for the rest of the page's life, and the region variant
 * the catalog asked for (en-GB's "12 July" against en-US's "July 12") would
 * never take effect. */
const formatters = new Map<string, Intl.RelativeTimeFormat>();

function formatter(locale: Locale): Intl.RelativeTimeFormat {
    const tag = dateLocale(locale);
    let existing = formatters.get(tag);

    if (!existing) {
        existing = new Intl.RelativeTimeFormat(tag, {
            numeric: "auto",
        });

        formatters.set(tag, existing);
    }

    return existing;
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Renders a calendar date as "12 июля" / "July 12", adding the year only when
 * it differs from the current one.
 *
 * Used for placement times the server can only bound rather than pin down. A
 * relative phrasing is not an option there: "более " needs the genitive in
 * Russian ("более 3 часов") while Intl produces the nominative ("3 часа"), so
 * gluing them together is ungrammatical for most counts.
 */
export function formatDate(
    timestamp: number,
    locale: Locale,
    now = Date.now(),
): string {
    const date = new Date(timestamp);
    const sameYear = date.getFullYear() === new Date(now).getFullYear();

    // Same reason as `formatters` above: the tag, not the locale.
    const key = `${dateLocale(locale)}:${sameYear}`;
    let existing = dateFormatters.get(key);

    if (!existing) {
        existing = new Intl.DateTimeFormat(dateLocale(locale), {
            day: "numeric",
            month: "long",
            ...(sameYear ? {} : { year: "numeric" }),
        });

        dateFormatters.set(key, existing);
    }

    return existing.format(date);
}

/**
 * Below this the label reads "now" rather than counting seconds.
 *
 * One second, not five: the pixel-info label ticks live, so "1 second ago",
 * "2 seconds ago" is the point of it. A wider window would swallow the first
 * few updates and make it look frozen.
 */
const JUST_NOW_MS = 1000;

/**
 * Renders a future timestamp as "через 3 часа" / "in 3 hours".
 *
 * The counterpart of `formatRelativeTime` for deadlines the server hands back
 * with a refusal - "wait a while" is not something a player can plan around,
 * and a week-long cooldown reads as broken rather than deliberate without the
 * number attached. Rounds *up*, unlike the past-facing direction: the deadline
 * has not passed until it has, and "через 6 дней" on something 6 days and 20
 * hours away invites a second attempt that gets refused again.
 *
 * @param now injectable so tests need no fake clock.
 */
export function formatTimeUntil(
    timestamp: number,
    locale: Locale,
    now = Date.now(),
): string {
    const rtf = formatter(locale);

    let delta = Math.max(0, timestamp - now) / 1000;

    if (delta < JUST_NOW_MS / 1000) return rtf.format(0, "second");

    for (const { amount, unit } of DIVISIONS) {
        if (delta < amount) return rtf.format(Math.ceil(delta), unit);

        delta /= amount;
    }

    return rtf.format(Math.ceil(delta), "year");
}

/**
 * Renders a past timestamp as "3 часа назад" / "3 hours ago".
 *
 * `Intl.RelativeTimeFormat` rather than a hand-rolled string because Russian
 * needs three plural forms (час / часа / часов) and the app's `t()` only does
 * `{{var}}` substitution - a hand-rolled version would have to carry its own
 * plural table. It also means the number never enters a translation key.
 *
 * @param now injectable so tests need no fake clock.
 */
export function formatRelativeTime(
    timestamp: number,
    locale: Locale,
    now = Date.now(),
): string {
    const rtf = formatter(locale);

    /* Server-stamped placement time against a client clock: a few seconds of
     * skew is normal, and without the clamp a pixel just placed reads "через 3
     * секунды". Future timestamps are never meaningful here. */
    let delta = Math.max(0, now - timestamp) / 1000;

    if (delta < JUST_NOW_MS / 1000) return rtf.format(0, "second");

    for (const { amount, unit } of DIVISIONS) {
        if (delta < amount) return rtf.format(-Math.floor(delta), unit);

        delta /= amount;
    }

    return rtf.format(-Math.floor(delta), "year");
}
