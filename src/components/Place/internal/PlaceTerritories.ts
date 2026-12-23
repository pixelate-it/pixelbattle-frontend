import { requestPlaceFrame } from "@utils/placeFrame";
import { Graphics, type DestroyOptions } from "pixi.js";
import {
    displayedCorner,
    territoriesShown,
    useInfoStore,
    usePlaceStore,
    useTerritoriesStore,
    useTimeTravelStore,
} from "@stores";
import type { TerritoryTag } from "@interfaces";
import { sectorOrigin, toRender } from "@utils";
import { bus } from "@utils/events";

/* Light enough that the artwork still reads through it - this is a reading of
 * who holds the canvas, laid over the canvas, not a replacement for it the way
 * the heatmap is. The border carries the boundary on its own at any zoom. */
const FILL_ALPHA = 0.22;
const BORDER_ALPHA = 0.75;

/**
 * A tag's colour on the canvas: its own, or one derived from its id so that
 * two uncoloured neighbours are still told apart. Deterministic, so a tag
 * does not change colour between polls or between viewers.
 */
function territoryColor(tag: TerritoryTag | null): string {
    if (tag?.color) return tag.color;

    let hash = 0;
    for (const char of tag?.id ?? "")
        hash = (hash * 31 + char.charCodeAt(0)) | 0;

    return `hsl(${Math.abs(hash) % 360}, 70%, 50%)`;
}

/**
 * Who holds which sector, drawn over the canvas: a tint in the holder's
 * colour and a border around each held sector.
 *
 * Drawn in the image's own coordinates like `PlaceGrid` and `PlaceFrame`, and
 * redrawn rather than moved when the window does: a sector is named in the
 * same coordinates as a pixel, so it goes through the same `toRender` with
 * the displayed corner.
 *
 * Hidden while the canvas shows the past, for the reason the heatmap is: the
 * server only knows who holds what *now*, and drawing that over an hour-old
 * canvas would read as history being wrong. Hidden in a season without the
 * tag war too, where the toggles that could turn it off are gone.
 *
 * Holds a watch on the map only while it is actually drawn - one without a
 * poll: holders change only at a sample, and the socket says so then.
 */
export class PlaceTerritories extends Graphics {
    private unsubscribers: (() => void)[] = [];
    private release: (() => void) | null = null;

    constructor() {
        super();

        // A reading aid over the canvas; everything interactive is below it.
        this.eventMode = "none";

        this.unsubscribers.push(
            /* Only what is drawn from: a load also flips `isLoading` twice,
             * and redrawing every sector on each of those was three full
             * redraws per load for one change. */
            useTerritoriesStore.subscribe((state, previous) => {
                if (
                    state.map !== previous.map ||
                    state.visible !== previous.visible
                )
                    this.redraw();
            }),
            useTimeTravelStore.subscribe((state, before) => {
                if (
                    state.active !== before.active ||
                    state.corner !== before.corner
                )
                    this.redraw();
            }),
            // The canvas' corner moves with an expansion that grows left or up.
            useInfoStore.subscribe((state, before) => {
                const a = state.info,
                    b = before.info;
                if (
                    a?.tagsEnabled !== b?.tagsEnabled ||
                    a?.canvas?.minX !== b?.canvas?.minX ||
                    a?.canvas?.minY !== b?.canvas?.minY
                )
                    this.redraw();
            }),
        );
        bus.on("place:reload", this.redraw);

        this.redraw();
    }

    private redraw = () => {
        const shownBefore = this.visible;
        this.clear();

        const { map, index } = useTerritoriesStore.getState();
        const shown = territoriesShown();
        const size = usePlaceStore.getState().image?.size;

        if (!shown || !map || !index || !size) {
            if (shownBefore) requestPlaceFrame();
            this.visible = false;
            this.watch(shown);
            return;
        }

        const corner = displayedCorner();

        for (const sector of map.sectors) {
            if (sector.holder === null) continue;

            const origin = toRender(
                sectorOrigin(sector, map.sectorSize),
                corner,
            );

            // Clipped to the canvas: an edge sector is only partly on it.
            const left = Math.max(origin.x, 0);
            const top = Math.max(origin.y, 0);
            const right = Math.min(origin.x + map.sectorSize, size.x);
            const bottom = Math.min(origin.y + map.sectorSize, size.y);

            if (right <= left || bottom <= top) continue;

            const color = territoryColor(index.tag(sector.holder));

            this.rect(left, top, right - left, bottom - top)
                .fill({ color, alpha: FILL_ALPHA })
                .stroke({
                    color,
                    alpha: BORDER_ALPHA,
                    width: 1,
                    pixelLine: true,
                });
        }

        requestPlaceFrame();
        this.visible = true;
        this.watch(shown);
    };

    /**
     * Started and stopped with what is drawn, not with the toggle alone: the
     * layer hidden by time travel has no use for a fresh map.
     *
     * Last in `redraw`, and with a placeholder taken first, because starting
     * a watch fetches at once and the store notifies synchronously - so this
     * re-enters `redraw` from inside itself. Called mid-draw, the inner pass
     * would clear what the outer one had drawn and the outer would then draw
     * over it; called before the placeholder, the inner pass would take a
     * second watch that nothing releases, and the map would stay loaded for
     * good.
     */
    private watch(shown: boolean) {
        if (shown && !this.release) {
            this.release = () => {};
            this.release = useTerritoriesStore
                .getState()
                .watch({ poll: false });
        } else if (!shown && this.release) {
            this.release();
            this.release = null;
        }
    }

    public override destroy(options?: DestroyOptions) {
        for (const unsubscribe of this.unsubscribers) unsubscribe();
        this.unsubscribers = [];
        bus.off("place:reload", this.redraw);

        this.release?.();
        this.release = null;

        super.destroy(options);
    }
}
