import type { Size } from "pixi.js";

/**
 * Ceiling on the RGBA bytes a rendered snapshot may occupy.
 *
 * The canvas is allocated at `width * scale` by `height * scale`, so the cost
 * grows with the square of the multiplier - which is why the safe multiplier
 * has to be recomputed from whatever region is selected right now.
 */
export const MAX_SNAPSHOT_BYTES = 128 * 1024 * 1024;

/**
 * Largest multiplier this selection can be rendered at, or 0 for a selection
 * with no area. Truncated to two decimals so the number shown in the UI is a
 * value the bound actually permits.
 */
export function safeSnapshotScale(
    size: Size,
    maxBytes = MAX_SNAPSHOT_BYTES
): number {
    const baseBytes = size.width * size.height * 4;
    if (baseBytes === 0) return 0;

    return Math.floor(Math.sqrt(maxBytes / baseBytes) * 100) / 100;
}

/**
 * The multiplier that may safely be used for this selection.
 *
 * Belongs next to the allocation rather than only in the field that sets it,
 * because the two drift apart on their own: the multiplier survives for the
 * life of the page while the ceiling is recomputed per selection. Picking x579
 * on a 10x10 detail is legal, and still sitting there when the whole canvas is
 * selected next it would ask for a 579000px canvas - which no browser
 * allocates, so the snapshot silently comes out empty.
 *
 * A selection with no area is left alone: there is nothing to bound, and
 * clamping to 0 would only trip the "multiplier must be positive" guard.
 */
export function clampSnapshotScale(
    scale: number,
    size: Size,
    maxBytes = MAX_SNAPSHOT_BYTES
): number {
    const safe = safeSnapshotScale(size, maxBytes);
    if (safe === 0) return scale;

    return Math.min(scale, safe);
}
