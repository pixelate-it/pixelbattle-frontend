import { t } from "@stores";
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

export const ALLOW_COLLAPSE = true;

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

function roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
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
    maxWidth: number,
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

export function paintNotice() {
    const linkVisible = !!config.media.help[0];

    const dpr = (window.devicePixelRatio || 1) * SUPERSAMPLE;

    function open() {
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
            t("place.bots_nsfw_content_hate_symbols_swastika_the_z_symb"),
            width - pad * 2,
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
        if (linkVisible) ctx.fillText(linkText, pad, y);

        const linkRect: Rect = {
            x: pad,
            y,
            w: ctx.measureText(linkText).width,
            h: lineHeight,
        };

        return { canvas, linkRect };
    }

    function closed() {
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

        return canvas;
    }

    return { ...open(), tab: closed() };
}

export function noticeLayout(width: number) {
    const cardWidth = width * CARD_WIDTH_RATIO;
    const tabHeight = width * CLOSED_LENGTH_RATIO;
    const tabWidth = (tabHeight * CLOSED_DEPTH_CSS) / CLOSED_LENGTH_CSS;

    return {
        card: {
            x: width * (1 + CANVAS_GAP_RATIO),
            y: 0,
            width: cardWidth,
            height: (cardWidth * CARD_HEIGHT_CSS) / CARD_WIDTH_CSS,
        },
        tab: {
            x: width - tabWidth * TAB_OVERLAP_RATIO,
            y: 0,
            width: tabWidth,
            height: tabHeight,
        },
    };
}
