/**
 * The shareable camera position: `?x=6&y=6&zoom=12`.
 *
 * `x`/`y` are canvas pixel coordinates (the tile the camera is centred on),
 * `zoom` is the viewport scale. Kept pure so both the reader and the writer can
 * be unit-tested without a Pixi viewport.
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
        // Trailing zeroes back off via Number(): 12.00 -> "12", 12.30 -> "12.3"
        params.set("zoom", String(Number(view.zoom.toFixed(ZOOM_PRECISION))));
    } else {
        params.delete("zoom");
    }

    return `?${params.toString()}`;
}

/** Absolute link to a view, for the clipboard. */
export function viewParamsUrl(view: ViewParams, location: Location): string {
    return `${location.origin}${location.pathname}${writeViewParams(view, location.search)}`;
}
