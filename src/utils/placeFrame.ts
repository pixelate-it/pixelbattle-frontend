// The socket can be live before the renderer mounts. Flush first so that a
// texture change and a camera move in the same frame reach the same paint.
let pending: number | null = null;
let flush: (() => void) | null = null;
const painters = new Set<FrameRequestCallback>();

function paint(time: number) {
    const before = flush;
    flush = null;
    before?.();
    pending = null;
    for (const draw of painters) draw(time);
}

export function requestPlaceFrame() {
    if (pending === null && (painters.size || flush))
        pending = requestAnimationFrame(paint);
}

export function flushBeforePaint(callback: () => void) {
    flush = callback;
    requestPlaceFrame();
}

export function watchPlaceFrame(draw: FrameRequestCallback) {
    painters.add(draw);
    return () => {
        painters.delete(draw);
        if (!painters.size && !flush && pending !== null) {
            cancelAnimationFrame(pending);
            pending = null;
        }
    };
}
