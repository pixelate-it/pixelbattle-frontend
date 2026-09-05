import { usePickerStore } from "@stores";
import type { Viewport } from "pixi-viewport";

/** What "common.lock_canvas_position" holds down. */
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
export function applyViewportLock(viewport: Viewport): void {
    const locked = usePickerStore.getState().isEnabled.lock;

    for (const plugin of MOVEMENT_PLUGINS) {
        if (locked) viewport.plugins.pause(plugin);
        else viewport.plugins.resume(plugin);
    }
}
