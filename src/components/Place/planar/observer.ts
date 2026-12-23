import { reschedulePlaceFrame, watchPlaceFrame } from "@utils/placeFrame";

const IDLE_MS = 15_000;
const IDLE_INTERVAL = 1000 / 10;
const UNFOCUSED_INTERVAL = 1000 / 5;

/** Only pending work needs a deadline. An unchanged board has no idle timer. */
export function watchPlanarFrame(draw: FrameRequestCallback) {
    const listeners = new AbortController();
    const { signal } = listeners;

    let focused = document.hasFocus();
    let lastInput = focused ? performance.now() : -Infinity;

    const interval = (now: number) => {
        if (document.hidden) return Infinity;
        if (now - lastInput < IDLE_MS) return 0;

        return focused ? IDLE_INTERVAL : UNFOCUSED_INTERVAL;
    };

    const wake = () => {
        // Hovering another window can deliver pointer events without focus.
        if (!focused) return;

        const now = performance.now();
        const observing = now - lastInput >= IDLE_MS;

        lastInput = now;

        if (observing) reschedulePlaceFrame();
    };

    const focus = () => {
        focused = true;
        wake();
    };

    const blur = () => {
        focused = false;
        lastInput = -Infinity;
        reschedulePlaceFrame();
    };

    const visibility = () => {
        focused = document.hasFocus();
        lastInput = focused ? performance.now() : -Infinity;
        reschedulePlaceFrame();
    };

    // Capture input before canvas tools or UI panels can stop propagation.
    for (const type of [
        "pointermove",
        "pointerdown",
        "pointerup",
        "wheel",
        "keydown",
        "keyup",
    ]) {
        window.addEventListener(type, wake, {
            capture: true,
            passive: true,
            signal,
        });
    }

    window.addEventListener("focus", focus, { signal });
    window.addEventListener("blur", blur, { signal });
    document.addEventListener("visibilitychange", visibility, { signal });

    const stop = watchPlaceFrame(draw, interval);

    return () => {
        listeners.abort();
        stop();
    };
}
