/**
 * Dedupes concurrent callers of an async factory behind one shared promise.
 *
 * Several stores fetch something exactly once but get asked for it from more
 * than one place before the first answer lands (place image, game info, mode
 * manifests) - without this, each caller fires its own request and whichever
 * response arrives last silently wins.
 *
 * Cleared by identity when the run settles, success or failure: a call that
 * has already been replaced must not null out its successor's slot.
 *
 * `pending()` is for the callers that cannot simply join: one that needs an
 * answer newer than a run already out (a forced refetch, a snapshot that has
 * to cover a moment) waits that run out and starts its own.
 */
export function dedupeInflight<T>() {
    let inflight: Promise<T> | null = null;

    const join = (factory: () => Promise<T>): Promise<T> => {
        if (inflight) return inflight;

        const run = factory().finally(() => {
            if (inflight === run) inflight = null;
        });

        inflight = run;
        return run;
    };

    return Object.assign(join, { pending: () => inflight !== null });
}
