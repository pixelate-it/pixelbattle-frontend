import type { Size } from "@classes/Point";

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
 * with no area.
 *
 * A **whole** multiplier, and that is the point rather than a rounding
 * convenience: the render allocates `width * scale` by `height * scale` and
 * draws the selection across all of it, so a fractional multiplier asks for a
 * canvas a fraction of a pixel wide. The browser takes whole pixels, the
 * drawing is scaled to the number that was asked for, and every pixel of the
 * snapshot lands a fraction off the grid - which is what "the snapshot looks
 * shifted" was.
 *
 * Never below 1 for a selection that has area: x1 is the smallest render worth
 * offering, and no canvas the server will hand out (`MAX_CANVAS_AREA`) is
 * large enough for x1 to reach the ceiling anyway.
 */
export function safeSnapshotScale(
    size: Size,
    maxBytes = MAX_SNAPSHOT_BYTES,
): number {
    const baseBytes = size.width * size.height * 4;
    if (baseBytes === 0) return 0;

    return Math.max(1, Math.floor(Math.sqrt(maxBytes / baseBytes)));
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
 *
 * The fraction is dropped here as well as bounded, since this is the last
 * thing every render path passes through - see safeSnapshotScale for why a
 * fractional multiplier comes out misaligned.
 */
export function clampSnapshotScale(
    scale: number,
    size: Size,
    maxBytes = MAX_SNAPSHOT_BYTES,
): number {
    const safe = safeSnapshotScale(size, maxBytes);
    if (safe === 0) return scale;

    return Math.min(Math.floor(scale), safe);
}
