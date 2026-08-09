import { Graphics, type DestroyOptions } from "pixi.js";
import { useModesStore, usePlaceStore } from "@stores";
import { bus } from "@utils/events";

/** Length of one dash and of the gap after it, in canvas pixels. */
const DASH = 3;
const GAP = 2;

/**
 * The dashed frame a season's canvas is allowed to grow into.
 *
 * Only the Inflation mode draws one, and without it that mode is unreadable:
 * a canvas that grows and shrinks with no stated limit looks like the server
 * misbehaving rather than like a game with a ceiling. The frame is the promise
 * - this far, and the canvas is nowhere near it yet.
 *
 * Positioned from the canvas rather than from canonical coordinates, and it can
 * be: the mode always resizes centred, so the frame is simply `maxSide` square
 * about the middle of whatever the canvas currently is. Nothing to convert, and
 * nothing to go stale after a resize.
 */
export class PlaceFrame extends Graphics {
    private unsubscribe: (() => void) | null = null;

    constructor() {
        super();

        // Purely a reading of the canvas; everything interactive is below it.
        this.eventMode = "none";

        this.unsubscribe = useModesStore.subscribe(this.redraw);
        /* The frame is placed relative to the canvas, so it has to be redrawn
         * when the canvas itself is swapped - which is what a resize looks
         * like from here: a fresh image of a different size. */
        bus.on("place:reload", this.redraw);

        this.redraw();
    }

    private redraw = () => {
        this.clear();

        const max = useModesStore.getState().find("inflation")
            ?.inflation?.maxSide;
        const size = usePlaceStore.getState().image?.size;

        this.visible = !!max && !!size;
        if (!max || !size) return;

        /* Centred on the canvas, which is where the mode keeps it. Half-pixel
         * inset so a one-pixel stroke lands on the boundary rather than
         * straddling two rows of canvas pixels. */
        const left = (size.x - max) / 2 + 0.5;
        const top = (size.y - max) / 2 + 0.5;
        const right = left + max - 1;
        const bottom = top + max - 1;

        for (const [x1, y1, x2, y2] of [
            [left, top, right, top],
            [left, bottom, right, bottom],
            [left, top, left, bottom],
            [right, top, right, bottom],
        ] as const) {
            this.dash(x1, y1, x2, y2);
        }

        /* Thin and dim: it has to read as a boundary rather than as something
         * drawn on the canvas, and it sits over artwork players care about. */
        this.stroke({ width: 1, color: 0x888888, alpha: 0.9 });
    };

    /** Pixi has no dashed stroke, so the dashes are drawn as short segments. */
    private dash(x1: number, y1: number, x2: number, y2: number) {
        const length = Math.hypot(x2 - x1, y2 - y1);
        if (!length) return;

        const stepX = ((x2 - x1) / length) * (DASH + GAP);
        const stepY = ((y2 - y1) / length) * (DASH + GAP);
        const runX = ((x2 - x1) / length) * DASH;
        const runY = ((y2 - y1) / length) * DASH;

        for (let at = 0; at < length; at += DASH + GAP) {
            const from = at / (DASH + GAP);
            const startX = x1 + stepX * from;
            const startY = y1 + stepY * from;

            this.moveTo(startX, startY);
            /* Clamped so the last dash stops at the corner instead of running
             * past it and leaving a stub outside the frame. */
            const overshoot = Math.max(0, at + DASH - length);
            this.lineTo(
                startX + runX - (runX * overshoot) / DASH,
                startY + runY - (runY * overshoot) / DASH,
            );
        }
    }

    public override destroy(options?: DestroyOptions) {
        this.unsubscribe?.();
        this.unsubscribe = null;
        bus.off("place:reload", this.redraw);

        super.destroy(options);
    }
}
