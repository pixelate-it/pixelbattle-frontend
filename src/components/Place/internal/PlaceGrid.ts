import type { Viewport } from "pixi-viewport";
import { Graphics, type DestroyOptions } from "pixi.js";
import { useGridStore, usePlaceStore } from "@stores";
import { bus } from "@utils/events";

/**
 * Below this many screen pixels per canvas pixel, a 1px-pitch grid has lines
 * closer together than a device pixel can resolve - they stop reading as a
 * grid and blend into a flat, dimmed wash over the whole canvas instead. The
 * geometry is still built at this zoom (so no redraw is needed once the
 * player zooms back in), only its visibility is gated on scale.
 */
const MIN_SCALE = 4;

/**
 * The 1px pixel grid, toggled from the Utilities panel.
 *
 * Drawn in the image's own coordinates, same as PlaceFrame - a line per row
 * and column of the canvas as it currently is, redrawn whenever that size
 * changes (`place:reload`) rather than converted, since nothing here is
 * shared or persisted. `pixelLine` keeps every line a single device pixel
 * wide regardless of the viewport's zoom - without it the stroke width scales
 * with the same transform as the lines' spacing, so past 1x zoom each line
 * grows wider than the cell it is meant to outline.
 */
export class PlaceGrid extends Graphics {
    private unsubscribe: (() => void) | null = null;
    private readonly onZoomed = () => this.applyVisibility();

    constructor(private readonly viewport: Viewport) {
        super();

        // Purely a reading aid over the canvas; everything interactive is below it.
        this.eventMode = "none";

        this.unsubscribe = useGridStore.subscribe(this.redraw);
        bus.on("place:reload", this.redraw);
        viewport.on("zoomed", this.onZoomed);

        this.redraw();
    }

    private redraw = () => {
        this.clear();

        const enabled = useGridStore.getState().visible;
        const size = usePlaceStore.getState().image?.size;

        if (!enabled || !size) {
            this.visible = false;
            return;
        }

        for (let x = 0; x <= size.x; x++) {
            this.moveTo(x, 0);
            this.lineTo(x, size.y);
        }
        for (let y = 0; y <= size.y; y++) {
            this.moveTo(0, y);
            this.lineTo(size.x, y);
        }

        this.stroke({ width: 1, color: 0x888888, alpha: 0.35, pixelLine: true });

        this.applyVisibility();
    };

    private applyVisibility() {
        this.visible =
            useGridStore.getState().visible &&
            !!usePlaceStore.getState().image?.size &&
            this.viewport.scale.x >= MIN_SCALE;
    }

    public override destroy(options?: DestroyOptions) {
        this.unsubscribe?.();
        this.unsubscribe = null;
        bus.off("place:reload", this.redraw);
        this.viewport.off("zoomed", this.onZoomed);

        super.destroy(options);
    }
}
