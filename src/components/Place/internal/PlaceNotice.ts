import {
    Container,
    FederatedPointerEvent,
    Point,
    Sprite,
    Texture,
} from "pixi.js";
import type { Viewport } from "pixi-viewport";
import type { AppImage } from "@classes";
import { t, useLocaleStore, useNoticeStore, usePlaceStore } from "@stores";
import { bus } from "@utils/events";
import { config } from "@config";

// Resolution the card/pill are drawn at - only affects how crisp the
// text looks, not the size the note actually appears on the canvas (see
// the *_RATIO constants below for that).
const CARD_WIDTH_CSS = 260;
const CARD_HEIGHT_CSS = 190;
const CARD_PADDING_CSS = 16;
// Drawn tall rather than wide: its long edge runs along the canvas's
// edge (the "wide side facing the canvas"), with only its short edge as
// the bit that pokes outward - like a real bookmark/file tab, rather
// than a label sticking straight out sideways. Depth is a bit bigger
// than a plain 110/3 slenderness would suggest, so the rotated text
// below has enough clearance either side of it to keep its own padding
// without pushing into the part hidden behind the canvas.
const CLOSED_LENGTH_CSS = 110;
const CLOSED_DEPTH_CSS = 44;

// Same padding-to-size ratio as the card, rather than reusing its literal
// pixel value - CLOSED_DEPTH_CSS is much smaller than CARD_WIDTH_CSS, so
// the card's padding would eat the entire tab.
const CLOSED_PADDING_CSS =
    CLOSED_LENGTH_CSS * (CARD_PADDING_CSS / CARD_WIDTH_CSS);

// The note is a world-space object, so its displayed size and the gap
// to the canvas are both fractions of the canvas's own width - a fixed
// world-unit size would look comically oversized on a small canvas (the
// default world size is 200x200) and tiny on a large one.
const CARD_WIDTH_RATIO = 0.3;
const CLOSED_LENGTH_RATIO = 0.14;
const CANVAS_GAP_RATIO = 0.02;

const ALLOW_COLLAPSE = true;

// How much of the closed tab's own width tucks in behind the canvas
// edge (hidden - see the z-order note on PlaceNotice below), leaving the
// remainder peeking out past it.
const TAB_OVERLAP_RATIO = 0.4;

// Rounded corners temporarily removed per request. Restore with 8 for
// the card and CLOSED_DEPTH_CSS/2 for the pill (its original full-pill
// shape) to bring them back.
const CARD_CORNER_RADIUS_CSS = 0;
const CLOSED_CORNER_RADIUS_CSS = 0;

// Extra supersampling on top of devicePixelRatio, since this sprite
// scales up with the viewport's zoom (up to 50x) - without headroom the
// text would visibly blur/pixelate well before max zoom.
const SUPERSAMPLE = 3;

// A sticky-note yellow instead of the app's usual dark UI chrome - this
// is meant to read as a literal note pinned next to the canvas.
const NOTE_BACKGROUND = "#fde68a";
const NOTE_TEXT = "#3f2d12";
const NOTE_TEXT_MUTED = "rgba(63, 45, 18, 0.65)";
const NOTE_LINK = "#1d4ed8";

interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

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

function roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number
) {
    const words = text.split(" ");
    const lines: string[] = [];
    let line = "";

    for (const word of words) {
        const attempt = line ? `${line} ${word}` : word;

        if (line && ctx.measureText(attempt).width > maxWidth) {
            lines.push(line);
            line = word;
        } else {
            line = attempt;
        }
    }
    if (line) lines.push(line);

    return lines;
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
        onTap: (event: FederatedPointerEvent) => void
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

        const dpr = (window.devicePixelRatio || 1) * SUPERSAMPLE;

        {
            const width = CARD_WIDTH_CSS * dpr;
            const height = CARD_HEIGHT_CSS * dpr;
            const pad = CARD_PADDING_CSS * dpr;

            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d")!;

            ctx.fillStyle = NOTE_BACKGROUND;
            roundRect(ctx, 0, 0, width, height, CARD_CORNER_RADIUS_CSS * dpr);
            ctx.fill();

            ctx.textBaseline = "top";
            ctx.fillStyle = NOTE_TEXT;
            ctx.font = `600 ${16 * dpr}px Montserrat, sans-serif`;
            ctx.fillText(t("place.rules"), pad, pad);

            if (ALLOW_COLLAPSE) {
                ctx.fillStyle = NOTE_TEXT_MUTED;
                ctx.font = `400 ${13 * dpr}px Montserrat, sans-serif`;
                ctx.textAlign = "right";
                ctx.fillText("×", width - pad, pad);
                ctx.textAlign = "left";
            }

            const lineHeight = 18 * dpr;
            const lines = wrapText(
                ctx,
                t(
                    "place.bots_nsfw_content_hate_symbols_swastika_the_z_symb"
                ),
                width - pad * 2
            );
            let y = pad + 30 * dpr;
            for (const line of lines) {
                ctx.fillText(line, pad, y);
                y += lineHeight;
            }

            y += 8 * dpr;
            const linkText = t("place.full_rules");
            ctx.fillStyle = NOTE_LINK;
            ctx.font = `600 ${13 * dpr}px Montserrat, sans-serif`;
            if (this.linkHit.visible) ctx.fillText(linkText, pad, y);

            const linkRect: Rect = {
                x: pad,
                y,
                w: ctx.measureText(linkText).width,
                h: lineHeight
            };
            this.linkHit.position.set(linkRect.x, linkRect.y);
            this.linkHit.width = linkRect.w;
            this.linkHit.height = linkRect.h;

            replaceTexture(
                this.openSprite,
                Texture.from({ resource: canvas, scaleMode: "linear" }, true)
            );
        }

        {
            // Tall canvas: width is the short/protruding edge, height is
            // the long edge that runs along the canvas's own boundary.
            const width = CLOSED_DEPTH_CSS * dpr;
            const height = CLOSED_LENGTH_CSS * dpr;

            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d")!;

            ctx.fillStyle = NOTE_BACKGROUND;
            roundRect(ctx, 0, 0, width, height, CLOSED_CORNER_RADIUS_CSS * dpr);
            ctx.fill();

            // The near side (toward x=0) is what ends up tucked behind
            // the canvas (see TAB_OVERLAP_RATIO in layout()), so the text
            // is centered in the visible remainder instead of the full
            // width - centering on the full width would let it dip back
            // behind the canvas edge. Padded off both that hidden
            // boundary and the outer edge the same amount, for symmetry.
            const pad = CLOSED_PADDING_CSS * dpr;
            const hidden = width * TAB_OVERLAP_RATIO;
            const visibleCenterX = (hidden + pad + (width - pad)) / 2;

            // Rotated to run along the tall shape's long edge, reading
            // top-to-bottom.
            ctx.save();
            ctx.translate(visibleCenterX, height / 2);
            ctx.rotate(Math.PI / 2);
            ctx.fillStyle = NOTE_TEXT;
            ctx.font = `600 ${13 * dpr}px Montserrat, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(t("place.rules"), 0, 0);
            ctx.restore();

            replaceTexture(
                this.closedSprite,
                Texture.from({ resource: canvas, scaleMode: "linear" }, true)
            );
        }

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

        // Sized as a fraction of the canvas's own width (not a fixed
        // world-unit constant - that would dwarf a small canvas and be
        // invisible on a large one), keeping each card's original aspect
        // ratio so the text layout drawn onto its texture still fits.
        const cardWidth = size.x * CARD_WIDTH_RATIO;
        // Sized/positioned on openContainer rather than openSprite
        // directly - openSprite stays an unscaled (0,0) child of it, so
        // this scale applies equally to linkHit alongside it.
        this.openContainer.width = cardWidth;
        this.openContainer.height =
            cardWidth * (CARD_HEIGHT_CSS / CARD_WIDTH_CSS);

        // The long edge (vertical, along the canvas boundary) drives the
        // scale here, same idea as the card above - the short edge (the
        // horizontal, protruding one) follows from its aspect ratio.
        const closedLength = size.x * CLOSED_LENGTH_RATIO;
        this.closedSprite.height = closedLength;
        this.closedSprite.width =
            closedLength * (CLOSED_DEPTH_CSS / CLOSED_LENGTH_CSS);

        // Starts at the canvas's own top-right corner, offset outward by
        // a gap that's also relative to canvas size - beside the canvas,
        // not overlapping it, and scaling with zoom like everything else
        // on the canvas instead of staying a fixed screen size.
        const gap = size.x * CANVAS_GAP_RATIO;
        this.openContainer.x = size.x + gap;
        this.openContainer.y = 0;

        // The tab is pulled back toward the canvas so a chunk of its own
        // width sits underneath it - PlaceContainer renders it behind
        // PlaceView, so that chunk gets covered, leaving only the rest
        // peeking out past the edge.
        this.closedSprite.x =
            size.x - this.closedSprite.width * TAB_OVERLAP_RATIO;
        this.closedSprite.y = 0;
    }
}
