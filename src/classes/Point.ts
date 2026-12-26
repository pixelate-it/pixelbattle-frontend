import type { Coordinate } from "@utils/coordinates";

/** Mutable UI position. Stored and shared values use canonical coordinates. */
export class Point {
    constructor(
        public x = 0,
        public y = 0,
    ) {}

    set(x = 0, y = x) {
        this.x = x;
        this.y = y;

        return this;
    }

    clone() {
        return new Point(this.x, this.y);
    }

    equals(other: Coordinate) {
        return other.x === this.x && other.y === this.y;
    }

    copyFrom(other: Coordinate) {
        return this.set(other.x, other.y);
    }
}

export interface Size {
    width: number;
    height: number;
}
