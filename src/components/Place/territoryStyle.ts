import type { TerritoryTag } from "@interfaces";

/* Light enough that the artwork still reads through it - this is a reading of
 * who holds the canvas, laid over the canvas, not a replacement for it the way
 * the heatmap is. The border carries the boundary on its own at any zoom. */
export const FILL_ALPHA = 0.22;
export const BORDER_ALPHA = 0.75;

/**
 * A tag's colour on the canvas: its own, or one derived from its id so that
 * two uncoloured neighbours are still told apart. Deterministic, so a tag
 * does not change colour between polls or between viewers.
 */
export function territoryColor(tag: TerritoryTag | null): string {
    if (tag?.color) return tag.color;

    let hash = 0;
    for (const char of tag?.id ?? "")
        hash = (hash * 31 + char.charCodeAt(0)) | 0;

    return `hsl(${Math.abs(hash) % 360}, 70%, 50%)`;
}
