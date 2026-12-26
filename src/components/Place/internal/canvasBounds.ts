import type { Coordinate } from "@utils/coordinates";

// The right and bottom edges are exclusive.
export function isOutsideCanvas(point: Coordinate, size: Coordinate): boolean {
    return point.x < 0 || point.x >= size.x || point.y < 0 || point.y >= size.y;
}
