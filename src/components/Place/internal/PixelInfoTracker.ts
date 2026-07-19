import { Point } from "pixi.js";
import { useCoordinatesStore } from "@stores";
import { config } from "@config";
import type { PlacePointer } from "./PlacePointer";

export class PixelInfoTracker {
    private lastPoint = new Point(-1, -1);
    private timeoutId = -1;

    constructor(private pointer: PlacePointer) {}

    public onHover(point: Point) {
        useCoordinatesStore.setState({ coordinates: point.clone() });
        this.pointer.hover(point);

        if (this.lastPoint.equals(point)) return;
        if (this.timeoutId !== -1) {
            window.clearTimeout(this.timeoutId);
            this.timeoutId = -1;
        }

        useCoordinatesStore.getState().info = "loading";
        this.lastPoint = point.clone();
        this.timeoutId = window.setTimeout(() => {
            if (
                useCoordinatesStore.getState().coordinates.x === -1 ||
                useCoordinatesStore.getState().coordinates.y === -1
            ) {
                return;
            }
            useCoordinatesStore.getState().fetchInfo();
        }, config.time.pixelInfo);
    }

    public onOut() {
        useCoordinatesStore.getState().removeCoordinates();
        this.pointer.out();
    }
}
