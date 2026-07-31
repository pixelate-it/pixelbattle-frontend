import { FederatedPointerEvent, Point, Sprite, Texture } from "pixi.js";
import { OverlayViewMode, useOverlayStore, type OverlayState } from "@stores";
import type { Viewport } from "pixi-viewport";
import { applyViewportLock } from "./viewportLock";

export class PlaceOverlay extends Sprite {
    id: number;
    loaded = false;
    private dragging = false;
    private dragOffset = new Point();
    private viewport: Viewport;
    private isCurrent = false;
    private unsubscribe: (() => void) | null = null;
    private retry: ReturnType<typeof setTimeout> | null = null;

    constructor(id: number, viewport: Viewport) {
        super();
        this.id = id;
        this.interactive = true;

        this.eventMode = "static";
        this.hitArea = {
            contains: () => false
        };
        this.viewport = viewport;

        this.setup();
        this.on("pointerdown", this.onDragStart, this);
        this.on("pointerup", this.onDragEnd, this);
        this.on("pointerupoutside", this.onDragEnd, this);
        this.on("pointermove", this.onPointerMove, this);
    }

    private onDragStart(ev: FederatedPointerEvent) {
        const pos = ev.getLocalPosition(this.parent!);
        this.dragging = true;
        this.dragOffset.set(pos.x - this.x, pos.y - this.y);
        this.alpha = 0.7;
        this.viewport.plugins.pause("drag");
    }

    private onDragEnd() {
        this.dragging = false;
        this.alpha = 1;
        // Not resume("drag"): that also releases the canvas lock, if it is on.
        applyViewportLock(this.viewport);
        this.position.x = Math.round(this.x);
        this.position.y = Math.round(this.y);

        if (this.isCurrent)
            useOverlayStore.getState().setPosition(this.position);
    }

    private onPointerMove(ev: FederatedPointerEvent) {
        const parentPos = ev.getLocalPosition(this.parent!);

        if (this.dragging && this.isCurrent) {
            this.position.set(
                Math.round(parentPos.x - this.dragOffset.x),
                Math.round(parentPos.y - this.dragOffset.y)
            );
            return;
        }
    }

    private update = (v: OverlayState) => {
        this.isCurrent = v.current === this.id;
        if (
            (v.current !== this.id && v.viewMode !== OverlayViewMode.All) ||
            v.viewMode === OverlayViewMode.Nothing
        ) {
            this.hide();
            return;
        }

        const curr = v.overlays[this.id];
        if (!curr || curr.image === undefined) return;

        if (curr.opacity === 0) {
            this.alpha = 0;
        } else curr.opacity && (this.alpha = curr.opacity / 100);
        if (curr.position) {
            this.position = curr.position;
        }
        this.loaded = true;
        if (this.loaded) this.show();
        this.width = curr.image.size.x;
        this.height = curr.image.size.y;
    };

    private setup() {
        this.update(useOverlayStore.getState());
        this.unsubscribe = useOverlayStore.subscribe(this.update);
    }

    /**
     * Sprites are dropped whenever an overlay is removed, not only when the
     * canvas tears down - so releasing the subscription matters twice over.
     * Left attached, a removed overlay's sprite kept running update() (and
     * rebuilding textures) on every store change for the life of the page.
     */
    public override destroy(options?: Parameters<Sprite["destroy"]>[0]) {
        this.unsubscribe?.();
        this.unsubscribe = null;

        if (this.retry !== null) {
            clearTimeout(this.retry);
            this.retry = null;
        }

        /* show() builds a texture per call, so this sprite owns whichever one
         * is currently bound - unless it is the shared Texture.WHITE that
         * hide() parks here, which must outlive every sprite. */
        const texture = this.texture;
        const owned = texture && texture !== Texture.WHITE;

        super.destroy(options);

        if (owned) texture.destroy(true);
    }

    private hide() {
        this.visible = false;

        this.texture = Texture.WHITE;
    }

    private show() {
        this.visible = true;
        const state = useOverlayStore.getState();
        if (
            state.overlays[this.id] !== undefined &&
            state.overlays[this.id].image
        ) {
            this.texture = Texture.from({
                resource: state.overlays[this.id].image.canvas,
                scaleMode: "nearest"
            });
        } else {
            //this.update(useOverlayStore.getState());
            // Tracked so destroy() can cancel it: this re-enters update() ->
            // show(), so an overlay that never gets an image reschedules
            // itself every 100ms - on a sprite that may already be gone. // !!!
            this.retry = setTimeout(
                () => this.update(useOverlayStore.getState()),
                100,
            );
        }
    }
}
