import { usePickerStore } from "@stores";
import type { Viewport } from "pixi-viewport";

/** What "Закрепить позицию холста" holds down. */
const MOVEMENT_PLUGINS = ["drag", "wheel", "pinch"] as const;

/**
 * Reasserts the canvas lock on `viewport`.
 *
 * The lock is a *state*, but pixi-viewport only offers pause/resume - an edge,
 * on a flag anything else may set. Two consequences this exists to cover:
 *
 * - A feature that pauses "drag" for a gesture of its own (dragging an
 *   overlay, dragging out a snapshot selection) used to hand it back with a
 *   bare `resume("drag")`, which silently releases the lock. The button stays
 *   lit over a canvas that pans again, and nothing short of toggling it twice
 *   puts it back.
 * - A viewport built while the lock is already on starts with its plugins
 *   running: the lock was switched on before it existed, and a state nobody
 *   re-emits never reaches it.
 *
 * Idempotent, so it is always safe to call - including for plugins the caller
 * never paused.
 */
/**
 * How many in-progress gestures (a stencil drag, a snapshot resize) currently
 * need "drag" paused, independent of the position-lock button.
 *
 * viewport.plugins.pause()/resume() is a bare on/off switch, not a stack -
 * two independent callers pausing the same plugin and one of them resuming
 * it releases it for *both*. A stencil picked up while the lock button was
 * off used to lose its pause the moment any unrelated applyViewportLock()
 * ran (another stencil leaving edit mode, the lock keybind toggling mid-
 * gesture) - the canvas started panning underneath the finger still holding
 * it. Counted here instead, so applyViewportLock() only ever resumes "drag"
 * once nothing is still holding it and the lock button is off.
 */
let dragGestures = 0;

/**
 * Marks one in-progress gesture as needing "drag" paused - see
 * `dragGestures` above. Pair with exactly one `endDragGesture` call, however
 * the gesture ends (release, cancel, or the stencil/selection being torn
 * down mid-drag).
 */
export function startDragGesture(viewport: Viewport): void {
    dragGestures++;
    viewport.plugins.pause("drag");
}

/** Releases one gesture's hold from `startDragGesture` and reasserts the lock. */
export function endDragGesture(viewport: Viewport): void {
    dragGestures = Math.max(0, dragGestures - 1);
    applyViewportLock(viewport);
}

export function applyViewportLock(viewport: Viewport): void {
    const locked = usePickerStore.getState().isEnabled.lock;

    for (const plugin of MOVEMENT_PLUGINS) {
        const held = locked || (plugin === "drag" && dragGestures > 0);
        if (held) viewport.plugins.pause(plugin);
        else viewport.plugins.resume(plugin);
    }
}
