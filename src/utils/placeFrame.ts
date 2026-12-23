// The socket can be live before the renderer mounts. Flush first so that a
// texture change and a camera move in the same frame reach the same paint.
type FrameInterval = (now: number) => number;

const painters = new Map<FrameRequestCallback, FrameInterval | undefined>();

let flush: (() => void) | null = null;
let pending: number | null = null;
let timer: number | null = null;
let requested = false;
let lastPaint = -Infinity;

function paint(time: number) {
    const before = flush;
    flush = null;
    before?.();

    pending = null;
    requested = false;
    lastPaint = performance.now();

    for (const draw of painters.keys()) draw(time);
}

function queueFrame() {
    timer = null;
    pending = requestAnimationFrame(paint);
}

export function requestPlaceFrame() {
    if (requested || (!painters.size && !flush)) return;

    requested = true;

    // All painters share the socket flush. Use the fastest visible consumer.
    const now = performance.now();
    let interval = painters.size ? Infinity : 0;

    for (const getInterval of painters.values()) {
        interval = Math.min(interval, getInterval?.(now) ?? 0);
    }

    // Keep a single dirty flag while hidden. Visibility changes resume it.
    if (interval === Infinity) return;

    const wait = lastPaint + interval - now;

    if (wait > 0) timer = window.setTimeout(queueFrame, wait);
    else queueFrame();
}

/** Re-evaluate pending work after a visibility, input or lifecycle change. */
export function reschedulePlaceFrame() {
    if (!requested) return;

    if (timer !== null) clearTimeout(timer);
    if (pending !== null) cancelAnimationFrame(pending);

    timer = null;
    pending = null;
    requested = false;

    requestPlaceFrame();
}

export function flushBeforePaint(callback: () => void) {
    flush = callback;
    requestPlaceFrame();
}

export function watchPlaceFrame(
    draw: FrameRequestCallback,
    interval?: FrameInterval,
) {
    if (!painters.size) lastPaint = -Infinity;

    painters.set(draw, interval);
    reschedulePlaceFrame();

    return () => {
        if (painters.delete(draw)) reschedulePlaceFrame();
    };
}
