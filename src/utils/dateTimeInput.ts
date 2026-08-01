/**
 * `<input type="datetime-local">` speaks local wall-clock time with no zone on
 * it, while everything else here is epoch ms. These are the two directions of
 * that conversion, kept apart from the components that use them because the
 * offset arithmetic is the part that is easy to get wrong - and wrong by a
 * whole timezone, which looks like the control jumping hours on its own.
 */

/** Epoch ms → the `YYYY-MM-DDTHH:mm` the input expects, in local time. */
export function toDateTimeInput(ms: number): string {
    const date = new Date(ms);

    /* toISOString() renders UTC, so the local offset is subtracted first and
     * the "Z" it produces is then simply ignored. getTimezoneOffset() is
     * minutes *behind* UTC, hence the subtraction rather than an addition. */
    const local = new Date(ms - date.getTimezoneOffset() * 60_000);

    return local.toISOString().slice(0, 16);
}

/**
 * The input's value → epoch ms, or null when it is empty or half-typed.
 *
 * A `datetime-local` value carries no zone, so `Date` reads it as local time,
 * which is what the player typed.
 */
export function fromDateTimeInput(value: string): number | null {
    if (!value) return null;

    const ms = new Date(value).getTime();

    return Number.isFinite(ms) ? ms : null;
}
