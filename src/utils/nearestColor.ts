import type { AppColor } from "@classes";

/**
 * The colour in `allowed` closest to `color`, as 0x00RRGGBB.
 *
 * For the eyedropper on a season that restricts its palette. The alternative
 * was refusing the pick outright, which reads as the tool being broken: the
 * player pressed on a pixel, something was clearly there, and nothing
 * happened. Snapping is a small lie about which colour they took and an
 * obvious one - the swatch that lights up is right there next to it.
 *
 * `allowed` empty returns null, since there is nothing to snap to; the caller
 * treats that as "no restriction".
 */
export function nearestColor(
    allowed: readonly number[],
    color: AppColor,
): number | null {
    if (!allowed.length) return null;

    const [r, g, b] = color.toUint8RgbArray();

    let best = allowed[0]!;
    let bestDistance = Infinity;

    for (const candidate of allowed) {
        const distance = weighted(
            r!,
            g!,
            b!,
            (candidate >> 16) & 0xff,
            (candidate >> 8) & 0xff,
            candidate & 0xff,
        );

        if (distance < bestDistance) {
            bestDistance = distance;
            best = candidate;
        }
    }

    return best;
}

/**
 * Squared "redmean" distance - plain RGB distance weighted by where in the red
 * axis the two colours sit.
 *
 * Not a real colour space, and it does not need to be: this is choosing
 * between at most a few dozen swatches, and straight Euclidean RGB is wrong
 * often enough to notice, most visibly by preferring a dark blue over a
 * mid-grey for something the eye reads as grey. Squared throughout, since only
 * the ordering is used.
 */
function weighted(
    r1: number,
    g1: number,
    b1: number,
    r2: number,
    g2: number,
    b2: number,
): number {
    const mean = (r1 + r2) / 2;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;

    return (
        (((512 + mean) * dr * dr) >> 8) +
        4 * dg * dg +
        (((767 - mean) * db * db) >> 8)
    );
}
