import { round } from "es-toolkit";

/**
 * The shareable camera position: `?x=6&y=6&zoom=12`.
 *
 * `x`/`y` are **canonical** canvas coordinates (see `@utils/canonical`) - the
 * tile the camera is centred on, named in a way that survives an expansion.
 * The local coordinate that names the same tile changes whenever the canvas
 * grows around the artwork, and a link that stops pointing at what it was
 * shared for is worse than no link. Callers convert on both sides; this module
 * only moves numbers in and out of a query string.
 *
 * Deliberately still `x`/`y` rather than a new pair of keys. Before a season's
 * first expansion the origin is zero and the two readings are identical, so
 * every link in the wild today is already a correct canonical one - the change
 * only has to land before the next expansion, and then no migration exists to
 * get wrong.
 *
 * Negative values are legal: anything in space an expansion added on the left
 * or top sits before the origin. `zoom` is the viewport scale. Kept pure so
 * both the reader and the writer can be unit-tested without a Pixi viewport.
 */
export interface ViewParams {
    x: number;
    y: number;
    zoom?: number;
}

/** Zoom is rounded to this many decimals - a full float makes an ugly link. */
const ZOOM_PRECISION = 2;

const finite = (value: string | null): number | null => {
    if (value === null || value.trim() === "") return null;

    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Parses a shared view out of a query string.
 *
 * Returns null unless both coordinates are present and usable - a lone `zoom`
 * has nothing to centre on, and a malformed link should fall back to the
 * default framing rather than dropping the camera somewhere arbitrary.
 */
export function readViewParams(search: string): ViewParams | null {
    const params = new URLSearchParams(search);

    const x = finite(params.get("x"));
    const y = finite(params.get("y"));

    if (x === null || y === null) return null;

    const zoom = finite(params.get("zoom"));

    return {
        x,
        y,
        // Zoom is optional and must be positive; a zero or negative scale would
        // collapse the viewport.
        ...(zoom !== null && zoom > 0 ? { zoom } : {}),
    };
}

/**
 * Renders a view as a query string (including the leading "?"), preserving any
 * unrelated params already present in `search`.
 */
export function writeViewParams(view: ViewParams, search = ""): string {
    const params = new URLSearchParams(search);

    params.set("x", String(Math.round(view.x)));
    params.set("y", String(Math.round(view.y)));

    if (view.zoom !== undefined && view.zoom > 0) {
        // round() returns a number, so trailing zeroes never appear in the
        // first place: 12.00 -> "12", 12.30 -> "12.3"
        params.set("zoom", String(round(view.zoom, ZOOM_PRECISION)));
    } else {
        params.delete("zoom");
    }

    return `?${params.toString()}`;
}

/** Absolute link to a view, for the clipboard. */
export function viewParamsUrl(view: ViewParams, location: Location): string {
    return `${location.origin}${location.pathname}${writeViewParams(view, location.search)}`;
}

/**
 * The shared history moment, `?ts=<epoch ms>`.
 *
 * Kept out of ViewParams rather than folded into it, for two reasons: the
 * camera rewrites its own params on every settled move and knows nothing about
 * time travel, and `readViewParams` returns null without both coordinates - so
 * a link to a moment would be thrown away for want of an `x`. Both writers go
 * through URLSearchParams, so each preserves the other's keys.
 */
export function readHistoryParam(search: string): number | null {
    const at = finite(new URLSearchParams(search).get("ts"));

    // Epoch ms are positive; anything else is a broken link, not a moment.
    return at !== null && at > 0 ? at : null;
}

/** Writes that moment, or clears it on the way back to the present. */
export function writeHistoryParam(at: number | null, search = ""): string {
    const params = new URLSearchParams(search);

    if (at === null || !(at > 0)) params.delete("ts");
    else params.set("ts", String(Math.round(at)));

    const query = params.toString();

    // "" rather than a dangling "?" once the last param is gone.
    return query ? `?${query}` : "";
}
