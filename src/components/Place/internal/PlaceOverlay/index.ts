import { FederatedPointerEvent, Point, Sprite } from "pixi.js";
import { OverlayViewMode, useOverlayStore, type OverlayState } from "@stores";
import type { Viewport } from "pixi-viewport";
import { applyViewportLock } from "../viewportLock";
import { OverlayDragAvatar } from "./OverlayDragAvatar";
import { config } from "@config";
import { OverlayButtonsGroup } from "./OverlayButtonsGroup";
import { OverlaySprite } from "./OverlaySprite";

export class PlaceOverlay extends Sprite {
    id: number;
    loaded = false;
    private dragging = false;
    private dragOffset = new Point();
    private viewport: Viewport;
    private isCurrent = false;
    private unsubscribe: (() => void) | null = null;
    private editMode = false;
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
        if (this.editMode) this.alpha = 0.7;
        this.viewport.plugins.pause("drag");
        /* Hold to pick the stencil up. Only the one being shown, and only when
         * it is not already being moved - a press on any of the others used to
         * arm this too, and toggling the mode from a stencil that is not the
         * current one leaves the arrows and buttons on a different stencil
         * than the one that answers the drag. */
        if (!this.editMode && this.isCurrent) {
            this.pressTimeout = setTimeout(() => {
                useOverlayStore.getState().toggleDraggingMode();
            }, config.time.overlayPress);
        }
    }

    private onDragEnd() {
        this.dragging = false;
        this.alpha = 1;
        // Not resume("drag"): that also releases the canvas lock, if it is on.
        applyViewportLock(this.viewport);

        if (this.pressTimeout) {
            clearTimeout(this.pressTimeout);
            this.pressTimeout = undefined;
        }
        if (!this.editMode) return;
        this.position.x = Math.round(this.x);
        this.position.y = Math.round(this.y);

        if (this.isCurrent)
            useOverlayStore.getState().setPosition(this.position);
    }

    private onPointerMove(ev: FederatedPointerEvent) {
        const parentPos = ev.getLocalPosition(this.parent!);

        if (!this.editMode) return;
        if (this.dragging && this.isCurrent) {
            this.position.x = Math.round(parentPos.x - this.dragOffset.x);
            this.position.y = Math.round(parentPos.y - this.dragOffset.y);
            return;
        }
    }

    private update = (v: OverlayState) => {
        this.isCurrent = v.current === this.id;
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
            this.position = curr.position;
        }
        this.loaded = true;
        if (this.loaded) this.sprite.show();
        this.sprite.width = curr.image.size.x;
        this.sprite.height = curr.image.size.y;
        this.editMode = this.isCurrent ? v.draggingMode : false;
        if (this.editModeSprite) this.editModeSprite.visible = this.editMode;
        this.buttonGroup.visible = this.editMode;
    };

    private setup() {
        this.update(useOverlayStore.getState());

        this.editModeSprite = new OverlayDragAvatar(
            this.sprite.width,
            this.sprite.height,
        );
        this.editModeSprite.visible = this.editMode;

        this.addChild(this.editModeSprite);
        this.addChild(this.buttonGroup);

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

        /* A press that was still counting towards a pick-up would otherwise
         * fire against a destroyed sprite - and toggle the drag mode on for a
         * stencil that no longer exists. */
        if (this.pressTimeout) {
            clearTimeout(this.pressTimeout);
            this.pressTimeout = undefined;
        }

        this.sprite.destroy(options);
    }
}
