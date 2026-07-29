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
