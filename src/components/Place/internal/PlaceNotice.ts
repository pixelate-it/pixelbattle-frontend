import {
    Container,
    FederatedPointerEvent,
    Point,
    Sprite,
    Texture,
} from "pixi.js";
import type { Viewport } from "pixi-viewport";
import type { AppImage } from "@classes";
import { useLocaleStore, useNoticeStore, usePlaceStore } from "@stores";
import { bus } from "@utils/events";
import { config } from "@config";

import { ALLOW_COLLAPSE, paintNotice, noticeLayout } from "../notice";

// Sprites created bare (`new Sprite()`) start out on Pixi's shared
// Texture.EMPTY singleton - destroying that (or Texture.WHITE, also
// shared) would break texture rendering everywhere else in the app, so
// only ever dispose of textures this class actually created itself.
function replaceTexture(sprite: Sprite, next: Texture) {
    const previous = sprite.texture;

    sprite.texture = next;

    if (previous !== Texture.EMPTY && previous !== Texture.WHITE) {
        previous.destroy(true);
    }
}

// A rules/notice card pinned to the top-right corner of the pixel canvas
// itself (not the screen), so it pans AND zooms with the world exactly
// like the overlay stencils - shrinking as the player zooms out, rather
// than staying a fixed screen size.
//
// Not a Container itself: `openContainer` and `closedSprite` need to
// live at different points in PlaceContainer's own child order (the
// closed tab behind PlaceView, so the pixel canvas occludes the part
// tucked behind its edge; the open card in front, on top of
// everything), so PlaceContainer adds each of them directly rather
// than adding one wrapping container for both.
export class PlaceNotice {
    // openSprite can't directly parent linkHit itself - Pixi v8
    // deprecates addChild on Sprite (and other leaf render types),
    // since they're meant to stay childless. openContainer holds both,
    // and carries the width/height/position layout() used to set
    // directly on openSprite - openSprite stays an unscaled, unmoved
    // child of it, so linkHit's own position/size (in the same
    // texture-pixel units openSprite's local space always was) still
    // lines up with the drawn link text without any extra math.
    public openContainer = new Container();
    private openSprite = new Sprite();
    public closedSprite = new Sprite();
    // A dedicated hit-region sized to just the link text, rather than
    // hit-testing a click position against `linkRect` by hand - this is
    // what lets it show its own hover cursor independent of the rest of
    // the (otherwise inert, while collapsing is disabled) card.
    private linkHit = new Sprite(Texture.WHITE);

    private unsubscribeNotice: () => void;
    private unsubscribeLocale: () => void;

    constructor(private viewport: Viewport) {
        this.openContainer.addChild(this.openSprite, this.linkHit);

        this.openSprite.eventMode = "static";
        this.bindTap(this.openSprite, this.onOpenTap);

        this.linkHit.visible = !!config.media.help[0];
        this.linkHit.alpha = 0;
        this.linkHit.eventMode = "static";
        this.linkHit.cursor = "pointer";
        this.bindTap(this.linkHit, this.onLinkTap);

        this.closedSprite.eventMode = "static";
        this.bindTap(this.closedSprite, this.onClosedTap);

        this.redraw();
        this.unsubscribeNotice = useNoticeStore.subscribe(this.toggle);
        this.unsubscribeLocale = useLocaleStore.subscribe(this.redraw);
        // Every number layout() uses is a fraction of the canvas's own width,
        // so a canvas that changed size leaves the note sized and pinned to a
        // canvas that no longer exists - floating out in empty space after an
        // expansion, or sitting on top of the artwork after a smaller season
        // starts. The textures are size-independent, so only the layout is
        // redone here, not the redraw.
        bus.on("place:reload", this.relayout);
    }

    destroy() {
        this.unsubscribeNotice();
        this.unsubscribeLocale();
        bus.off("place:reload", this.relayout);
        // Not `destroy({ children: true })` on openContainer - that
        // would recurse into linkHit and try to destroy its
        // Texture.WHITE, which is shared. Destroy linkHit (sans
        // texture) and openSprite on their own first instead.
        this.linkHit.destroy();
        this.openSprite.destroy({ texture: true, textureSource: true });
        this.openContainer.destroy();
        this.closedSprite.destroy({ texture: true, textureSource: true });
    }

    /**
     * `pointertap` alone fires on any pointerdown/pointerup pair that share
     * the same target, with no distance check - and this sprite is pinned to
     * world space right where a drag starts, so it tracks the pointer for the
     * whole gesture and still counts as "the same target" at release. That
     * read every drag that happened to start on the note as a tap, toggling
     * it open/closed mid-pan instead of just panning through it.
     *
     * Mirrors PlaceLongPress's own cancel-on-move check: measured in screen
     * space (`event.global`), which is real pointer travel independent of
     * how far the world itself panned underneath it, against the same
     * distance pixi-viewport's own drag plugin uses to tell a tap from a
     * drag.
     */
    private bindTap(
        target: Sprite,
        onTap: (event: FederatedPointerEvent) => void,
    ) {
        let down: Point | null = null;

        target.on("pointerdown", (event: FederatedPointerEvent) => {
            down = event.global.clone();
        });

        const clear = () => {
            down = null;
        };

        target.on("pointerup", (event: FederatedPointerEvent) => {
            if (!down) return;

            const dx = event.global.x - down.x;
            const dy = event.global.y - down.y;
            clear();

            if (
                Math.abs(dx) >= this.viewport.threshold ||
                Math.abs(dy) >= this.viewport.threshold
            )
                return;

            onTap(event);
        });

        target.on("pointerupoutside", clear);
        target.on("pointercancel", clear);
    }

    private onLinkTap = (event: FederatedPointerEvent) => {
        event.stopPropagation();
        window.open(`${config.media.help[0]}/rules`, "_blank");
    };

    private onOpenTap = () => {
        if (!ALLOW_COLLAPSE) return;
        useNoticeStore.getState().setOpened(false);
    };

    private onClosedTap = () => {
        useNoticeStore.getState().setOpened(true);
    };

    private toggle = () => {
        const opened = ALLOW_COLLAPSE ? useNoticeStore.getState().opened : true;

        this.openContainer.visible = opened;
        this.closedSprite.visible = !opened;
    };

    public redraw = () => {
        this.toggle();

        const { canvas, tab, linkRect } = paintNotice();

        this.linkHit.position.set(linkRect.x, linkRect.y);
        this.linkHit.width = linkRect.w;
        this.linkHit.height = linkRect.h;

        replaceTexture(
            this.openSprite,
            Texture.from({ resource: canvas, scaleMode: "linear" }, true),
        );

        replaceTexture(
            this.closedSprite,
            Texture.from({ resource: tab, scaleMode: "linear" }, true),
        );

        this.layout();
    };

    /* Bound once, so bus.off() can still find it at teardown - the same
     * reasoning as PlaceView's boundReload. Laid out from the image the event
     * carries rather than from the store, since a reload is exactly the moment
     * the two can still disagree. */
    private relayout = (image: AppImage) => this.layout(image.size);

    private layout(canvasSize?: { x: number; y: number }) {
        const size = canvasSize ?? usePlaceStore.getState().image?.size;
        if (!size) return;

        const { card, tab } = noticeLayout(size.x);

        this.openContainer.setSize(card.width, card.height);
        this.openContainer.position.set(card.x, card.y);

        this.closedSprite.setSize(tab.width, tab.height);
        this.closedSprite.position.set(tab.x, tab.y);
    }
}
