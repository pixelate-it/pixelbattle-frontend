import { useEffect, useState } from "preact/hooks";

/**
 * A clock that ticks, for relative timestamps that would otherwise go stale
 * while they are on screen.
 *
 * @param intervalMs how often to re-render. Default 15s: a "minutes ago"
 * label only changes once a minute, and anything faster is re-rendering for
 * nothing. Pass 0 to freeze it.
 */
export function useNow(intervalMs = 15_000): number {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!intervalMs) return;

        const timer = setInterval(() => setNow(Date.now()), intervalMs);

        /* Tabs are throttled in the background, so the first tick after a
           tab regains focus can be late - catch up immediately rather than
           show a stale label for up to a whole interval. */
        const onVisible = () => {
            if (!document.hidden) setNow(Date.now());
        };

        document.addEventListener("visibilitychange", onVisible);

        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [intervalMs]);

    return now;
}
