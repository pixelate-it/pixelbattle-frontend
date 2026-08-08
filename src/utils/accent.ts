import { tagColor } from "./tag";

/**
 * A game mode's accent colour as CSS, or null to let the stylesheet decide.
 *
 * Delegates to `tagColor` rather than repeating its logic: a mode's accent has
 * exactly the tag problem - it is rendered on the app's black panels, and
 * Infection's own purple is dark enough to disappear there. Going through the
 * same function is what stops the two drifting apart on what "too dark" means.
 */
export function accentColor(value: number | undefined | null): string | null {
    if (value == null) return null;

    return tagColor(`#${value.toString(16).padStart(6, "0")}`);
}
