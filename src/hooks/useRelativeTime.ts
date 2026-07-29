import { useEffect, useState } from "preact/hooks";
import { formatRelativeTime, type Locale } from "@utils";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/**
 * How often the rendered label can change at a given age.
 *
 * "4 seconds ago" changes every second; "3 minutes ago" every minute; anything
 * measured in hours or days at most once an hour. Re-rendering faster than the
 * text can change is wasted work.
 */
function step(age: number): number {
    if (age < MINUTE) return SECOND;
    if (age < HOUR) return MINUTE;
    return HOUR;
}

/**
 * A relative timestamp that keeps itself current - "4 seconds ago" becomes
 * "5 seconds ago" on its own, with no refetch.
 *
 * Updates are scheduled to land on the moment the text actually changes rather
 * than polled on a fixed interval: at 4.3s old the next update is 0.7s away,
 * so the label flips exactly on the second instead of drifting up to a whole
 * interval behind.
 *
 * @param timestamp epoch ms, or null when there is nothing to show.
 */
export function useRelativeTime(
    timestamp: number | null | undefined,
    locale: Locale,
): string | null {
    // Only used to force a re-render; the value itself is derived below.
    const [, tick] = useState(0);

    useEffect(() => {
        if (timestamp == null) return;

        let timer: ReturnType<typeof setTimeout>;

        const schedule = () => {
            const age = Math.max(0, Date.now() - timestamp);
            const unit = step(age);

            /* Time until this label's next change, so a timestamp mid-way
             * through a second waits out the remainder rather than a full
             * unit. Clamped so a clock jump cannot schedule a busy loop. */
            const delay = Math.max(250, unit - (age % unit));

            timer = setTimeout(() => {
                tick((n) => n + 1);
                schedule();
            }, delay);
        };

        schedule();

        /* Background tabs are throttled, so a tab returning to the foreground
         * can be showing a label many units stale - refresh it at once rather
         * than waiting for the pending timer. */
        const onVisible = () => {
            if (document.hidden) return;

            clearTimeout(timer);
            tick((n) => n + 1);
            schedule();
        };

        document.addEventListener("visibilitychange", onVisible);

        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [timestamp]);

    if (timestamp == null) return null;

    return formatRelativeTime(timestamp, locale);
}
