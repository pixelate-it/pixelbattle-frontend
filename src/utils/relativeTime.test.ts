import { describe, expect, it } from "vitest";
import {
    dateLocale,
    formatDate,
    formatRelativeTime,
    formatTimeUntil,
} from "./relativeTime";
import { registerBcp47 } from "./i18n";

const NOW = new Date("2026-07-26T18:00:00.000Z").getTime();

const ago = (ms: number) => NOW - ms;
const ahead = (ms: number) => NOW + ms;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("dateLocale", () => {
    it("falls back to the bare locale code when no bcp47 tag is registered", () => {
        expect(dateLocale("de")).toBe("de");
    });

    it("returns the registered $meta.bcp47 tag once a catalog has loaded", () => {
        registerBcp47("pt", { $meta: { bcp47: "pt-BR" } });
        expect(dateLocale("pt")).toBe("pt-BR");
    });
});

describe("formatDate", () => {
    it("renders a bare day and month within the current year", () => {
        const at = new Date("2026-07-12T09:00:00.000Z").getTime();

        expect(formatDate(at, "ru", NOW)).toBe("12 июля");
        expect(formatDate(at, "en", NOW)).toBe("July 12");
    });

    it("adds the year once it differs from the current one", () => {
        const at = new Date("2024-03-04T09:00:00.000Z").getTime();

        expect(formatDate(at, "ru", NOW)).toBe("4 марта 2024 г.");
        expect(formatDate(at, "en", NOW)).toBe("March 4, 2024");
    });
});

describe("formatRelativeTime", () => {
    it("picks the right Russian plural form for each count", () => {
        // The whole reason for using Intl rather than a t() string: Russian
        // needs three forms and the count decides which.
        expect(formatRelativeTime(ago(HOUR), "ru", NOW)).toBe("1 час назад");
        expect(formatRelativeTime(ago(2 * HOUR), "ru", NOW)).toBe(
            "2 часа назад",
        );
        expect(formatRelativeTime(ago(5 * HOUR), "ru", NOW)).toBe(
            "5 часов назад",
        );
    });

    it("formats English equivalents", () => {
        expect(formatRelativeTime(ago(HOUR), "en", NOW)).toBe("1 hour ago");
        expect(formatRelativeTime(ago(3 * HOUR), "en", NOW)).toBe(
            "3 hours ago",
        );
    });

    it("steps up through the units", () => {
        expect(formatRelativeTime(ago(30 * SECOND), "en", NOW)).toBe(
            "30 seconds ago",
        );
        expect(formatRelativeTime(ago(5 * MINUTE), "en", NOW)).toBe(
            "5 minutes ago",
        );
        expect(formatRelativeTime(ago(3 * DAY), "en", NOW)).toBe("3 days ago");
    });

    it("prefers the idiomatic wording for a count of one", () => {
        // numeric: "auto" - "вчера" reads better than "1 день назад" in a
        // hover label, and Intl picks the right word per locale.
        expect(formatRelativeTime(ago(DAY), "en", NOW)).toBe("yesterday");
        expect(formatRelativeTime(ago(DAY), "ru", NOW)).toBe("вчера");
        expect(formatRelativeTime(ago(400 * DAY), "en", NOW)).toBe("last year");
    });

    it("collapses only the first second to 'now'", () => {
        expect(formatRelativeTime(ago(0), "en", NOW)).toBe("now");
        expect(formatRelativeTime(ago(500), "en", NOW)).toBe("now");
        expect(formatRelativeTime(ago(500), "ru", NOW)).toBe("сейчас");
    });

    it("counts individual seconds, which is what a ticking label shows", () => {
        /* The pixel-info label updates itself every second, so these have to
         * be distinguishable - a wider "now" window would make a fresh pixel
         * look frozen for the first few updates. */
        expect(formatRelativeTime(ago(2 * SECOND), "en", NOW)).toBe(
            "2 seconds ago",
        );
        expect(formatRelativeTime(ago(4 * SECOND), "en", NOW)).toBe(
            "4 seconds ago",
        );
        expect(formatRelativeTime(ago(5 * SECOND), "ru", NOW)).toBe(
            "5 секунд назад",
        );
    });

    it("clamps a future timestamp instead of saying 'in 3 seconds'", () => {
        // Server-stamped placement time vs a client clock that runs slow.
        expect(formatRelativeTime(NOW + 3 * SECOND, "en", NOW)).toBe("now");
        expect(formatRelativeTime(NOW + HOUR, "ru", NOW)).toBe("сейчас");
    });
});

describe("formatTimeUntil", () => {
    it("counts forwards, in both languages", () => {
        expect(formatTimeUntil(ahead(3 * HOUR), "ru", NOW)).toBe(
            "через 3 часа",
        );
        expect(formatTimeUntil(ahead(3 * HOUR), "en", NOW)).toBe("in 3 hours");
        expect(formatTimeUntil(ahead(5 * HOUR), "ru", NOW)).toBe(
            "через 5 часов",
        );
    });

    it("rounds up, so the deadline it names has really passed", () => {
        /* A tag disband cooldown is a whole number of days that starts ticking
         * the moment it is set, so every read of it is a fraction under. Down
         * would advertise a moment that still refuses the player. */
        expect(formatTimeUntil(ahead(7 * DAY - MINUTE), "en", NOW)).toBe(
            "in 7 days",
        );
        expect(formatTimeUntil(ahead(7 * DAY - MINUTE), "ru", NOW)).toBe(
            "через 7 дней",
        );
        expect(formatTimeUntil(ahead(90 * MINUTE), "en", NOW)).toBe(
            "in 2 hours",
        );
    });

    it("prefers the idiomatic wording for a count of one", () => {
        expect(formatTimeUntil(ahead(DAY), "en", NOW)).toBe("tomorrow");
        expect(formatTimeUntil(ahead(DAY), "ru", NOW)).toBe("завтра");
    });

    it("says 'now' for a deadline that has already passed", () => {
        // A clock a few seconds ahead of the server's, not a real wait.
        expect(formatTimeUntil(ago(HOUR), "en", NOW)).toBe("now");
        expect(formatTimeUntil(NOW, "ru", NOW)).toBe("сейчас");
    });
});
