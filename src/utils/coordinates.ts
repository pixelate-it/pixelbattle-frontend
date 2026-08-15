import type { CanvasSize } from "@interfaces";

/**
 * The one coordinate system, and the only place it is converted out of.
 *
 * **A pixel is named by a signed `(x, y)` pair and by nothing else.** The
 * origin is the canvas' top-left corner as the season started, so anything
 * painted into space an expansion added on the left or the top has negative
 * coordinates - an ordinary state, not an error case. That is what the server
 * sends, what a permalink carries, what a stencil stores, and what the
 * coordinate readout shows.
 *
 * What is *not* that pair is a position in the rendered image. An image is a
 * rectangle indexed from its own top-left, so drawing anything means
 * subtracting the canvas' corner first:
 *
 *     render = point  - corner
 *     point  = render + corner
 *
 * The rule everything here exists to enforce: **the coordinate is what
 * travels, the render position is what draws, and the conversion happens at
 * that boundary and nowhere else.** Nothing in the middle should be holding a
 * mix of the two.
 *
 * This replaced a scheme where the server sent a *local* coordinate - one that
 * changed meaning every time the canvas grew - plus an origin for the client
 * to undo it with. The shape of the code is much the same; what changed is
 * that only the renderer needs the conversion now, so a link, a stencil or a
 * tooltip cannot be built out of the wrong one.
 *
 * Kept free of store imports so both directions can be unit-tested on their
 * own, the same way `viewParams` is - callers read the corner off the info
 * store and pass it in.
 */
export interface Coordinate {
    x: number;
    y: number;
}

/** The canvas' top-left corner, in the coordinates a pixel is named by. */
export type Corner = Coordinate;

export const ORIGIN_CORNER: Corner = { x: 0, y: 0 };

/**
 * Reads the canvas' corner off a canvas description.
 *
 * Defensive on purpose: a season that has never been expanded leftwards or
 * upwards sits on the origin, so a missing value and a real zero mean the same
 * thing and neither is an error.
 */
export function canvasCorner(canvas: CanvasSize | null | undefined): Corner {
    return {
        x: canvas?.minX ?? 0,
        y: canvas?.minY ?? 0,
    };
}

/**
 * Where a coordinate sits in the rendered image.
 *
 * The result is not clamped: a coordinate can legitimately sit outside the
 * canvas that is loaded right now - a link from a wider moment of the season,
 * a stencil dragged past the edge. Callers that need a position on the canvas
 * clamp *after* this, never before; clamping the coordinate would fold a legal
 * negative onto zero and land in the corner.
 */
export function toRender(point: Coordinate, corner: Corner): Coordinate {
    return { x: point.x - corner.x, y: point.y - corner.y };
}

/** The coordinate a position in the rendered image names. */
export function fromRender(render: Coordinate, corner: Corner): Coordinate {
    return { x: render.x + corner.x, y: render.y + corner.y };
}
