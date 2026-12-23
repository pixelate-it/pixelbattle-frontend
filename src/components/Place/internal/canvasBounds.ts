import type { Coordinate } from "@utils/coordinates";

/**
 * Whether `point` falls outside a canvas of `size`.
 *
 * `>=`, not `>`: `size` is one past the last row/column, so a point sitting
 * exactly on it is already off the canvas - the id it would floor to is out
 * of range on the server. Re-implemented identically in four places
 * (PlaceContainer.onClick, PlaceLongPress.onStart, PlaceView.onPointerMove,
 * PlacePixelPlacer.placePixel) before this, which is how the `>`/`>=` fix
 * once needed doing four times over.
 */
export function isOutsideCanvas(point: Coordinate, size: Coordinate): boolean {
    return point.x < 0 || point.x >= size.x || point.y < 0 || point.y >= size.y;
}
