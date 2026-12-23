import { requestPlaceFrame } from "@utils/placeFrame";
import { Sprite, Texture } from "pixi.js";
import { AppFetch } from "@classes";
import { useHeatmapStore } from "@stores";

/**
 * The contested-pixel heatmap: a view *of* the canvas that replaces it.
 *
 * The server renders an opaque image, and this sits directly above the canvas
 * sprite at the same size, so turning it on swaps what you see rather than
 * tinting it. It was a translucent overlay first, which blended into the
 * artwork and made a once-placed pixel (coldest heat, blue) impossible to tell
 * from a pixel that was simply painted blue.
 *
 * Pointer events still pass through to the canvas underneath, so placing,
 * hovering and the eyedropper keep working while it is showing.
 *
 * Polls only while visible - the image is a full-canvas encode server-side,
 * and nobody watching the canvas normally needs it.
 */
export class PlaceHeatmap extends Sprite {
    private timer: ReturnType<typeof setInterval> | null = null;
    private unsubscribe: (() => void) | null = null;

    /** Invalidates a fetch whose toggle has since been turned off. */
    private generation = 0;

    constructor(private readonly intervalMs: number) {
        super();

        this.visible = false;
        /* Never takes pointer events: everything interactive belongs to the
         * canvas sprite below, which this only covers visually. */
        this.eventMode = "none";

        this.unsubscribe = useHeatmapStore.subscribe((state) =>
            this.apply(state.visible),
        );

        this.apply(useHeatmapStore.getState().visible);
    }

    private apply(visible: boolean) {
        requestPlaceFrame();
        this.visible = visible;

        if (!visible) {
            this.stop();
            /* Drop the image as well as the timer. Keeping it meant the next
             * toggle-on flashed the *previous* session's heat until the new
             * fetch landed, which reads exactly like a stale cache. */
            this.clear();
            return;
        }

        void this.refresh();

        this.timer ??= setInterval(() => void this.refresh(), this.intervalMs);
    }

    /** The ETag of the map on screen, so an unchanged one is not redrawn. */
    private etag: string | null = null;

    /** Releases the current texture, leaving nothing drawn. */
    private clear() {
        const previous = this.texture;

        this.texture = Texture.EMPTY;
        this.etag = null;

        if (previous && previous !== Texture.EMPTY) previous.destroy(true);
    }

    private async refresh() {
        const ticket = ++this.generation;

        try {
            const fetched = await AppFetch.heatmap(this.etag);

            // Toggled off, or superseded, while this was in flight.
            if (ticket !== this.generation || !this.visible) return;

            // Unchanged since the last one - nothing to redraw.
            if (!fetched) return;

            const previous = this.texture;

            this.texture = Texture.from({
                resource: fetched.image,
                scaleMode: "nearest",
            });
            requestPlaceFrame();
            this.etag = fetched.etag;

            /* The old texture owns GPU memory nothing references once it is
             * replaced - polling would otherwise leak one per refresh for as
             * long as the view stays open. */
            if (previous !== Texture.EMPTY && previous !== this.texture)
                previous.destroy(true);
        } catch {
            // A season with no heat yet 404s; leave whatever is showing.
        }
    }

    private stop() {
        this.generation++;
        if (!this.timer) return;

        clearInterval(this.timer);
        this.timer = null;
    }

    public destroy(options?: Parameters<Sprite["destroy"]>[0]) {
        this.stop();
        // The timer alone isn't the whole picture: apply(false) already
        // does both together (see above) - unmounting while the heatmap was
        // still showing left this half undone, leaking the last-fetched GPU
        // texture on every such teardown.
        this.clear();
        this.unsubscribe?.();
        this.unsubscribe = null;

        super.destroy(options);
    }
}
