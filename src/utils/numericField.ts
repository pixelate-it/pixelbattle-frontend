/**
 * Helpers for a bounded numeric input that stays typeable.
 *
 * The trap these exist to avoid: clamping the value on every keystroke while
 * the input is controlled from that same clamped value. A field bounded to
 * [100, 600] then cannot be typed into at all - "100" plus one digit is 1001,
 * which clamps straight to 600 and rewrites the box; deleting a digit leaves
 * 60, which clamps to 100. Every keystroke lands on a bound, so the only two
 * values reachable are the bounds themselves.
 *
 * The fix is to let a half-typed number be half-typed: commit only what is
 * already valid, and settle the rest when the field is done being edited.
 */

export interface NumericBounds {
    min?: number;
    max?: number;
}

function parse(draft: string): number | null {
    const trimmed = draft.trim();

    // Number("") and Number("   ") are both 0, which would read as a real
    // entry and commit the minimum the moment the box is cleared.
    if (!trimmed) return null;

    const value = Number(trimmed);

    return Number.isFinite(value) ? value : null;
}

/**
 * What a field should commit mid-typing, or null to leave the store alone.
 *
 * Out-of-range drafts return null rather than a clamped value: "2" on the way
 * to "250" is below a minimum of 100, and treating it as an entry of its own
 * is exactly what makes the field unusable.
 */
export function draftValue(
    draft: string,
    { min = -Infinity, max = Infinity }: NumericBounds = {},
): number | null {
    const value = parse(draft);
    if (value === null) return null;

    return value >= min && value <= max ? value : null;
}

/**
 * What a field settles on once editing ends - clamped, since by then a value
 * out of range is a final answer rather than a keystroke on the way to one.
 *
 * An empty or unparseable box falls back to what is already committed instead
 * of snapping to a bound: the user cleared it, they did not ask for 100.
 */
export function settleDraft(
    draft: string,
    fallback: number,
    { min = -Infinity, max = Infinity }: NumericBounds = {},
): number {
    const value = parse(draft);
    if (value === null) return fallback;

    return Math.min(Math.max(value, min), max);
}
