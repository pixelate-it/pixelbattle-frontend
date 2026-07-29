import { AppColor } from "@classes";

/**
 * Mirrors NAME_SCHEMA on the backend (`src/modules/tags/types.ts`).
 *
 * Shared by the create form and the search field so the two cannot drift. The
 * server is what actually enforces it; checking here saves a round trip that
 * could only ever come back 400 — and for the search field that matters, since
 * it fires on every keystroke.
 */
export const TAG_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const TAG_NAME_MAX_LENGTH = 12;

/**
 * Whether `value` is a legal tag name, and therefore also a legal `?q=` term.
 *
 * One rule for both: the search matches names, so a term no name could contain
 * is a request the server will refuse either way.
 */
export function isValidTagName(value: string): boolean {
    return (
        value.length > 0 &&
        value.length <= TAG_NAME_MAX_LENGTH &&
        TAG_NAME_PATTERN.test(value)
    );
}

/* Parsing a colour and walking its lightness is not free, and these render on
 * every pixel hover. The set of tag colours in play is tiny. */
const readable = new Map<string, string>();

/**
 * A tag's colour, lightened if it would be illegible on the app's backgrounds.
 *
 * Tag colours are user-chosen and the panels are black, so nothing stops
 * someone picking `#000000` and vanishing. Every place that renders a tag name
 * in its own colour goes through this, so they cannot disagree about what
 * "too dark" means.
 *
 * @returns null when there is no colour, letting the CSS fall back on its own.
 */
export function tagColour(colour: string | null | undefined): string | null {
    if (!colour) return null;

    const cached = readable.get(colour);
    if (cached !== undefined) return cached;

    let result: string;

    try {
        result = new AppColor(colour).onDarkSurface().toHex();
    } catch {
        // Not a colour this build can parse - let the CSS fallback take it.
        return null;
    }

    readable.set(colour, result);

    return result;
}
