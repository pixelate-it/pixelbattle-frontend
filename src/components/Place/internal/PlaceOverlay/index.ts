import { requestPlaceFrame } from "@utils/placeFrame";
import {
    Container,
    FederatedPointerEvent,
    Point,
    type DestroyOptions,
} from "pixi.js";
import {
    OverlayViewMode,
    displayedCorner,
    useInfoStore,
    useOverlayStore,
    useTimeTravelStore,
    type OverlayState,
} from "@stores";
import { fromRender, toRender } from "@utils";
import type { Viewport } from "pixi-viewport";
import {
    applyViewportLock,
    startDragGesture,
    endDragGesture,
} from "../viewportLock";
import { OverlayDragAvatar } from "./OverlayDragAvatar";
import { config } from "@config";
import { OverlayButtonsGroup } from "./OverlayButtonsGroup";
import { OverlaySprite } from "./OverlaySprite";

/* Canvas pixels a press may wander before it stops counting as a hold. In world
 * units rather than screen ones, so it scales with the zoom the same way the
 * stencil does - a jitter of a fraction of a canvas pixel is a steady finger at
 * any magnification. */
const PRESS_SLOP = 0.75;

/**
 * One stencil: the picture, the "being moved" chrome, and the gestures that
 * position it.
 *
 * A Container and not a Sprite. It never had a texture of its own - the picture
 * is `this.sprite` - so all it did with its Sprite-ness was carry children,
 * which Pixi 8 deprecates on a Sprite. Hit testing is unaffected: a Sprite on
 * the empty texture measures nothing, so the press was already landing on
 * `this.sprite` and bubbling up to the listeners here, and a plain Container
 * has no `containsPoint` to test against either.
 */
export class PlaceOverlay extends Container {
    id: number;
    loaded = false;
    private dragging = false;
    private dragOffset = new Point();
    /** Where the press that armed `pressTimeout` started, for PRESS_SLOP. */
    private pressOrigin = new Point();
    private viewport: Viewport;
    private isCurrent = false;
    /** Set from `update()`, so `onDragStart` can tell whether All mode makes
     * a press on a stencil that is not current pick-up-able too. */
    private viewMode = OverlayViewMode.Single;
    private unsubscribe: (() => void) | null = null;
    private editMode = false;
    /** Whether this instance is the one holding startDragGesture's pause. */
    private pausedDrag = false;
    private editModeSprite: OverlayDragAvatar | undefined;
    private pressTimeout: NodeJS.Timeout | undefined;
    private buttonGroup = new OverlayButtonsGroup();
    private sprite: OverlaySprite;

    constructor(id: number, viewport: Viewport) {
        super();
        this.id = id;
        this.sprite = new OverlaySprite(id);
        this.addChild(this.sprite);
        // this.interactive = true;

        this.eventMode = "static";

        this.viewport = viewport;

        this.setup();
        this.on("pointerdown", this.onDragStart, this);
        this.on("pointerup", this.onDragEnd, this);
        this.on("pointerupoutside", this.onDragEnd, this);
        // The OS can end a touch drag without ever sending a pointerup (an
        // incoming call, an edge-swipe back gesture) - without this the
        // stencil's own `dragging` flag, and any pause it took out on the
        // canvas' drag plugin, stuck for good.
        this.on("pointercancel", this.onDragEnd, this);
        /* Global, not the sprite's own: "pointermove" only fires while the
         * cursor is over the sprite, so a drag that moved faster than the
         * stencil could follow - or simply aimed past its edge - stopped dead
         * the moment the pointer left it, and the stencil sat there mid-drag.
         * The snapshot selection is dragged the same way for the same reason. */
        this.on("globalpointermove", this.onPointerMove, this);
    }

    private onDragStart(ev: FederatedPointerEvent) {
        const pos = ev.getLocalPosition(this.parent!);
        this.dragging = true;
        this.dragOffset.set(pos.x - this.x, pos.y - this.y);
        this.pressOrigin.copyFrom(pos);

        if (this.editMode) {
            requestPlaceFrame();
            this.alpha = 0.7;
            /* Only now. Pausing it on any press meant a stencil was a hole in
             * the canvas: putting a finger on one and dragging moved nothing at
             * all, because the plugin that pans the world had been switched off
             * for a gesture this stencil was not going to answer either. Off
             * the edit mode it is the canvas' drag, and it stays the canvas'. */
            startDragGesture(this.viewport);
            this.pausedDrag = true;

            /* Only here, and only because this press is the stencil's own drag
             * now - it must not also pan the canvas or place a pixel underneath
             * it. A plain press on a stencil that is *not* being moved (armed
             * below, to pick it up on a hold) used to stop propagation
             * unconditionally instead, on the grounds that it also reaches
             * PlaceLongPress's own long-press-to-eyedropper listener on the
             * viewport. That blocked every quick tap and pan that happened to
             * start over a stencil too, in every view mode - not just the
             * hold this was written to guard. PlaceLongPress now recognises a
             * press over a stencil itself (see its onStart) and skips arming,
             * so this stays only where it belongs. */
            ev.stopPropagation();
        }

        /* Hold to pick the stencil up. Any one being shown - which in Single
         * mode is only the current one, but in All mode is all of them - and
         * only when it is not already being moved.
         *
         * This used to arm only for the current stencil, on the grounds that
         * toggling the mode from one that is not current leaves the arrows
         * and buttons on a different stencil than the one that answers the
         * drag. That is still true of `toggleDraggingMode`, which is why a
         * press on a stencil that is not current calls `pickUp` instead: it
         * moves `current` and enters dragging mode together, in the same
         * store write, so the two can never end up naming different
         * stencils. */
        if (
            !this.editMode &&
            (this.isCurrent || this.viewMode === OverlayViewMode.All)
        ) {
            this.pressTimeout = setTimeout(() => {
                const overlays = useOverlayStore.getState();
                if (this.isCurrent) overlays.toggleDraggingMode();
                else overlays.pickUp(this.id);
            }, config.time.overlayPress);
        }
    }

    private onDragEnd() {
        this.dragging = false;

        this.clearPress();

        /* The gesture is over, so the canvas is the canvas' again - this is
         * what makes the pause last a drag rather than the whole edit mode.
         * Only released here if this press was the one that paused it -
         * applyViewportLock() alone still reasserts the lock button's own
         * state either way, without touching another gesture's hold. */
        if (this.pausedDrag) {
            this.pausedDrag = false;
            endDragGesture(this.viewport);
        } else {
            applyViewportLock(this.viewport);
        }

        if (!this.editMode) return;

        this.alpha = 1;
        this.position.x = Math.round(this.x);
        this.position.y = Math.round(this.y);

        /* The drag worked in render coordinates - that is what the pointer
         * gives - but the store keeps stencils by pixel coordinate so they
         * stay on their artwork across an expansion. This is the write half of
         * that boundary; `update` below is the read half. */
        if (this.isCurrent) {
            const point = fromRender(this.position, this.corner());

            useOverlayStore.getState().setPosition(new Point(point.x, point.y));
        }
    }

    /** The canvas' corner, for the two conversions below. */
    private corner() {
        return displayedCorner();
    }

    private onPointerMove(ev: FederatedPointerEvent) {
        if (!this.dragging) return;
        const parentPos = ev.getLocalPosition(this.parent!);

        if (!this.editMode) {
            /* A press that has travelled is a pan, not a hold. Without this the
             * stencil was picked up at the end of any drag that happened to
             * start on top of one and last longer than `overlayPress` - which,
             * now that such a drag pans the canvas, is most of them. */
            if (
                this.pressTimeout &&
                Math.hypot(
                    parentPos.x - this.pressOrigin.x,
                    parentPos.y - this.pressOrigin.y,
                ) > PRESS_SLOP
            )
                this.clearPress();

            return;
        }

        if (this.dragging && this.isCurrent) {
            requestPlaceFrame();
            this.position.x = Math.round(parentPos.x - this.dragOffset.x);
            this.position.y = Math.round(parentPos.y - this.dragOffset.y);
            return;
        }
    }

    private clearPress() {
        if (!this.pressTimeout) return;

        clearTimeout(this.pressTimeout);
        this.pressTimeout = undefined;
    }

    private update = (v: OverlayState) => {
        this.isCurrent = v.current === this.id;
        this.viewMode = v.viewMode;

        /* In Single mode, only the current stencil is even shown, so it is
         * the only one that can answer the pointer. In All mode every
         * stencil on screen is fair game - a long press picks up whichever
         * one is actually under the finger, same as `pickColorAt` samples
         * whichever one is actually under the cursor - so all of them stay
         * interactive there, not just the one that happens to be current.
         *
         * Stencils are stacked in the order they were added, so a later one is
         * drawn over an earlier one *and* wins its presses, same as before -
         * a stencil buried under another one still can't be reached until the
         * one on top is moved out of the way.
         *
         * "none" rather than "passive": it takes the whole subtree out of hit
         * testing, which is what lets the press through to the stencil below.
         * The accept and cancel buttons live under here too, and they belong to
         * the current stencil, which stays interactive.
         *
         * `viewMode !== Nothing` overrides both of those: Nothing hides every
         * stencil (see the early return below), and a hidden stencil left
         * `static` was invisible but still ate the press - the pick-up hold
         * still armed against nothing on screen, and a covered stencil still
         * couldn't be reached through it either. */
        this.eventMode =
            v.viewMode !== OverlayViewMode.Nothing &&
            (this.isCurrent || v.viewMode === OverlayViewMode.All)
                ? "static"
                : "none";

        /* Before the early return below, and that is the whole point: the drag
         * chrome belongs to whichever stencil is current *now*, so a stencil
         * that stops being current has to put it down even though it is about
         * to stop drawing itself entirely.
         *
         * It used to be set only on the path that survived, so switching
         * stencils mid-drag left the old one holding `editMode`, its black
         * drag backdrop and its accept/cancel buttons - visible over the new
         * one, because hide() only hides the picture, not the chrome hung
         * beside it. Two sets of buttons and a black square, and only one of
         * them answering the pointer.
         *
         * `viewMode !== Nothing` for the same reason: hiding the stencils to
         * check the drawing against the canvas underneath does not exit
         * dragging mode - `draggingMode` stays true in the store so the edit
         * resumes right where it was on the way back - but the chrome is
         * part of what "hidden" has to mean. Without this the backdrop and
         * the accept/cancel buttons floated over a canvas that was supposed
         * to be showing no stencils at all. */
        this.setEditMode(
            this.isCurrent &&
                v.viewMode !== OverlayViewMode.Nothing &&
                v.draggingMode,
        );

        if (
            (v.current !== this.id && v.viewMode !== OverlayViewMode.All) ||
            v.viewMode === OverlayViewMode.Nothing
        ) {
            this.sprite.hide();
            return;
        }

        const curr = v.overlays[this.id];
        if (!curr || curr.image === undefined) return;

        if (curr.opacity === 0) {
            this.sprite.alpha = 0;
        } else curr.opacity && (this.sprite.alpha = curr.opacity / 100);
        if (curr.position) {
            /* Stored as a coordinate, drawn at an offset into the image.
             * Converted on every sync rather than migrated once, which is what
             * makes an expansion arriving while the page is open a no-op here:
             * the corner moves, the next sync puts the stencil back on its
             * artwork. */
            const render = toRender(curr.position, this.corner());

            this.position.set(render.x, render.y);
        }
        this.loaded = true;
        if (this.loaded) this.sprite.show();
        this.sprite.width = curr.image.size.x;
        this.sprite.height = curr.image.size.y;

        /* The drag backdrop covers the stencil, so it is sized from the same
         * number rather than from whatever the sprite happened to measure when
         * it was built - see OverlayDragAvatar.resize. */
        this.editModeSprite?.resize(curr.image.size.x, curr.image.size.y);
    };

    /**
     * Puts the stencil into (or out of) "being moved" and shows the chrome that
     * goes with it.
     *
     * The mode itself no longer freezes the canvas. It used to pause the
     * viewport's drag plugin for as long as it lasted, so a stencil could only
     * be positioned against whatever happened to be on screen when you picked
     * it up - if the place it belonged was off to one side there was no way to
     * go and look, short of accepting the move and starting again.
     *
     * The pause belongs to the gesture instead (see onDragStart): a press on
     * the stencil moves the stencil, a press anywhere else pans the canvas
     * underneath it. The one case that has to be caught here is the hand-off,
     * because the mode is entered *by* a press that is still down - without
     * this the canvas and the stencil would both follow that same drag.
     */
    private setEditMode(editMode: boolean) {
        if (this.editMode === editMode) return;

        this.editMode = editMode;

        if (this.editModeSprite) this.editModeSprite.visible = editMode;
        this.buttonGroup.visible = editMode;

        if (editMode) {
            if (this.dragging && !this.pausedDrag) {
                startDragGesture(this.viewport);
                this.pausedDrag = true;
            }
            return;
        }

        this.dragging = false;
        this.alpha = 1;
        /* Whatever this stencil paused is released, including a gesture cut
         * short by it ceasing to be the current one - otherwise the canvas is
         * left unable to pan with nothing on screen to say why. Not a bare
         * resume("drag"): that would also release the canvas lock, if it is
         * on, and ignore another gesture still holding its own pause. */
        if (this.pausedDrag) {
            this.pausedDrag = false;
            endDragGesture(this.viewport);
        } else {
            applyViewportLock(this.viewport);
        }
    }

    private setup() {
        /* Both start hidden, because setEditMode only touches them when the
         * mode actually changes - and the first update() usually finds it
         * already false. A Container is visible by default, so the accept and
         * cancel buttons used to be drawn over every fresh stencil until
         * something toggled the mode for the first time. */
        this.buttonGroup.visible = false;

        this.update(useOverlayStore.getState());

        /* From the image rather than from `this.sprite`: update() above may
         * have taken the path that hides the stencil - every stencil but the
         * current one does, which after a reload is all of them - and a hidden
         * sprite is parked on a 1x1 texture. Measuring that produced a drag
         * backdrop one pixel square. */
        const image = useOverlayStore.getState().overlays[this.id]?.image;

        this.editModeSprite = new OverlayDragAvatar(
            image?.size.x ?? this.sprite.width,
            image?.size.y ?? this.sprite.height,
        );
        this.editModeSprite.visible = this.editMode;

        this.addChild(this.editModeSprite);
        this.addChild(this.buttonGroup);

        const unsubOverlays = useOverlayStore.subscribe(this.update);

        /* An expansion moves the canvas' corner without touching the overlay
         * store, so without this the stencil would keep drawing at the old
         * render position until something unrelated happened to nudge the
         * store - i.e. the exact failure this whole change is about, just
         * deferred. A time-travel frame drawn from its own corner moves it
         * the same way, which is why this watches both stores.
         *
         * Compared through displayedCorner() rather than raw: it treats a
         * missing minX/minY as 0, which a raw comparison does not - so before
         * info has ever loaded, undefined read against a real 0 looked like a
         * corner change that never happened. */
        let before = displayedCorner();
        const onCorner = () => {
            const after = displayedCorner();

            if (before.x === after.x && before.y === after.y) return;
            before = after;

            /* A resize landing mid-drag would otherwise snap `this.position`
             * back to the stencil's last *committed* position (the drag's own
             * movement lives only in `this.position` until onDragEnd commits
             * it) converted through the new corner - and leave `dragOffset`
             * stale for the rest of the gesture, since it isn't recomputed to
             * match the jump. Deferred rather than skipped: onDragEnd always
             * re-reads the corner fresh, so the drop still lands correctly
             * under whichever corner is current by then.
             *
             * Gated on editMode too: `dragging` is set by any press on this
             * stencil, including one that is only counting down towards a
             * pick-up (see onDragStart) and has not moved `this.position` at
             * all - skipping the resync for one of those left the stencil
             * drawn at its pre-expansion spot until an unrelated store
             * change happened to call update() again. */
            if (this.editMode && this.dragging) return;

            requestPlaceFrame();
            this.update(useOverlayStore.getState());
        };
        const unsubInfo = useInfoStore.subscribe(onCorner);
        const unsubTimeTravel = useTimeTravelStore.subscribe(onCorner);

        this.unsubscribe = () => {
            unsubOverlays();
            unsubInfo();
            unsubTimeTravel();
        };
    }

    /**
     * Sprites are dropped whenever an overlay is removed, not only when the
     * canvas tears down - so releasing the subscription matters twice over.
     * Left attached, a removed overlay's sprite kept running update() (and
     * rebuilding textures) on every store change for the life of the page.
     */
    public override destroy(options?: DestroyOptions) {
        this.unsubscribe?.();
        this.unsubscribe = null;

        /* A press that was still counting towards a pick-up would otherwise
         * fire against a destroyed sprite - and toggle the drag mode on for a
         * stencil that no longer exists. */
        this.clearPress();

        /* And a stencil deleted while it was being moved took the canvas' drag
         * plugin with it: nothing left on screen was holding it paused, and
         * nothing left was going to release it either. */
        this.setEditMode(false);

        /* Not just `this.sprite.destroy(options)`: that skipped Container's
         * own teardown entirely (removeAllListeners, `this.destroyed` never
         * becoming true - which is what let a still-in-flight OverlayButton
         * texture load write into an already-gone sprite, since its own
         * destroyed guard never tripped) and never destroyed editModeSprite
         * or buttonGroup at all, leaking their icon textures on every
         * removal. */
        super.destroy(options);
    }
}
