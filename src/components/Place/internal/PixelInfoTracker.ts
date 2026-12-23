import { debounce } from "es-toolkit";
import { Point } from "@classes/Point";
import { useCoordinatesStore } from "@stores";
import { config } from "@config";

interface PixelCursor {
    hover(point: Point): void;
    out(): void;
}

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

    constructor(private pointer: PixelCursor) {}

    public onHover(point: Point) {
        this.pointer.hover(point);

        // Several device-pixel moves can floor to the same canvas cell,
        // especially zoomed in - skip the store write (and its clone)
        // entirely rather than notifying subscribers of a "change" that
        // isn't one.
        if (this.lastPoint.equals(point)) return;

        // One write, not two: a bare `.info = "loading"` mutation after
        // setState() changed the field without ever notifying subscribers -
        // no set()/setState() call touched it - so the readout kept showing
        // the previous pixel's info against the new coordinates until the
        // debounced fetchInfo() below eventually called the real set().
        useCoordinatesStore.setState({
            coordinates: point.clone(),
            info: "loading",
        });
        this.lastPoint.copyFrom(point);
        this.fetchInfoDebounced();
    }

    public onOut() {
        useCoordinatesStore.getState().removeCoordinates();
        this.pointer.out();

        /* Otherwise `onHover` reads a hover on the very pixel just left as
         * the no-op it would be mid-hover - the readout `removeCoordinates`
         * just cleared never comes back, because `lastPoint` still names that
         * pixel and the equality check above short-circuits before the
         * fetch that would repopulate it. */
        this.lastPoint.set(-1, -1);
    }

    /* A hover just before teardown leaves a pending fetch that would land on a
     * canvas nobody is looking at, and write "loading" over the next mount's
     * coordinates readout. */
    public destroy() {
        this.fetchInfoDebounced.cancel();
    }
}
