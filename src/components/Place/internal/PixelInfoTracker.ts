import { debounce } from "es-toolkit";
import { Point } from "pixi.js";
import { useCoordinatesStore } from "@stores";
import { config } from "@config";
import type { PlacePointer } from "./PlacePointer";

export class PixelInfoTracker {
    private lastPoint = new Point(-1, -1);
    private readonly fetchInfoDebounced = debounce(() => {
        if (
            useCoordinatesStore.getState().coordinates.x === -1 ||
            useCoordinatesStore.getState().coordinates.y === -1
        ) {
            return;
        }
        useCoordinatesStore.getState().fetchInfo();
    }, config.time.pixelInfo);

    constructor(private pointer: PlacePointer) {}

    public onHover(point: Point) {
        useCoordinatesStore.setState({ coordinates: point.clone() });
        this.pointer.hover(point);

        if (this.lastPoint.equals(point)) return;

        useCoordinatesStore.getState().info = "loading";
        this.lastPoint = point.clone();
        this.fetchInfoDebounced();
    }

    public onOut() {
        useCoordinatesStore.getState().removeCoordinates();
        this.pointer.out();
    }
}
