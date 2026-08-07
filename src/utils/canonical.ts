import type { CanvasSize } from "@interfaces";

/**
 * Canonical coordinates: the ones that survive a canvas expansion.
 *
 * An expansion grows the canvas *around* the existing artwork, so unless it
 * was anchored top-left, every pixel gets a new (x, y) while nothing on screen
 * has actually moved. A canvas of 100x100 grown to 200x200 anchored centre
 * puts what was at (10, 10) at (60, 60) - so a link shared before the
 * expansion opens on empty space afterwards, and a stencil saved before it
 * lands 50 pixels off.
 *
 * The season's *origin* is how far the canvas' local (0, 0) has drifted from
 * the (0, 0) it started at - the anchor offsets of every expansion so far,
 * added up:
 *
 *     canonical = local - origin
 *     local     = canonical + origin
 *
 * The rule everything here exists to enforce: **what is persisted or shared is
 * canonical, what is rendered is local, and the conversion happens at that
 * boundary.** Nothing in the middle should be holding a mix of the two.
 *
 * Kept free of store imports so both directions can be unit-tested on their
 * own, the same way `viewParams` is - callers read the origin off the info
 * store and pass it in.
 */
export interface Origin {
    x: number;
    y: number;
}

export interface Coordinate {
    x: number;
    y: number;
}

export const ZERO_ORIGIN: Origin = { x: 0, y: 0 };

/**
 * Reads the origin off a canvas description.
 *
 * Defensive on purpose: an older backend does not send these fields at all,
 * and a season that has never been expanded has a zero origin anyway - so a
 * missing value and a real zero mean the same thing and neither is an error.
 */
export function canvasOrigin(canvas: CanvasSize | null | undefined): Origin {
    return {
        x: canvas?.originX ?? 0,
        y: canvas?.originY ?? 0,
    };
}

/**
 * Local (on-screen) coordinates for a canonical point.
 *
 * The result is not clamped: a canonical point can legitimately sit outside
 * the canvas that is loaded right now (a link from a wider moment of the
 * season, a stencil dragged past the edge). Callers that need a position on
 * the canvas clamp *after* this, never before - clamping the canonical value
 * would fold a legal negative coordinate onto zero and land in the corner.
 */
export function toLocal(canonical: Coordinate, origin: Origin): Coordinate {
    return { x: canonical.x + origin.x, y: canonical.y + origin.y };
}

/**
 * Canonical coordinates for a local point.
 *
 * May be negative, and that is not a bug to guard against: anything painted
 * into space an expansion added on the left or the top sits before the origin.
 * The origin itself is never negative - a resize is grow-only and an anchor
 * only ever adds room around the old artwork.
 */
export function toCanonical(local: Coordinate, origin: Origin): Coordinate {
    return { x: local.x - origin.x, y: local.y - origin.y };
}
