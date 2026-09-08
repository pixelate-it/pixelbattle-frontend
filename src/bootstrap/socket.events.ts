import { bus } from "@utils/events";
import {
    useCooldownStore,
    useInfoStore,
    useModesStore,
    usePlaceStore,
    useProfileStore,
    useTimeTravelStore,
    useWebsocketStore,
} from "@stores";
import { AppColor } from "@classes";
import { GameStatus, type CanvasSize } from "@interfaces";
import { canvasCorner } from "@utils";
import { Point } from "pixi.js";

bus.on("socket:status", (status) => useWebsocketStore.setState({ status }));
bus.on("socket:error", (error) => useWebsocketStore.setState({ error }));
bus.on("socket:reconnect_attempt", (attempts) =>
    useWebsocketStore.setState({ attempts }),
);
bus.on("socket:metrics", (metrics) => useWebsocketStore.setState(metrics));

/**
 * Whether a canvas-changing resync (`resyncCanvas`) is currently in flight.
 *
 * A resize can move the corner without touching width/height, and size alone
 * is what `imageMatchesCanvas()` used to check - so between the corner moving
 * on `useInfoStore` and the corrected snapshot landing, incoming pixel deltas
 * would keep computing local coordinates against the *old* corner over the
 * *old* image, silently misplacing them for the length of the resync. Tracked
 * here, at the one place that starts and ends a resync, rather than by
 * comparing corners on the image itself, which has none to compare.
 */
let canvasSyncPending = false;

bus.on("socket:state", (state) => {
    const previous = useInfoStore.getState().info;

    /* Lifecycle broadcasts carry the whole GameState; the online heartbeat
     * carries only `online`. `canvas` is the tell, and it matters because an
     * absent optional field is ambiguous otherwise: on a full payload a
     * missing `endsAt` means "open-ended", on a heartbeat it means "not
     * mentioned". Without the distinction an admin clearing the end time
     * never reaches connected clients. */
    const full = state.canvas !== undefined;

    /* Read off a full payload only, and for exactly that reason: a repeated
     * field cannot be optional on the wire, so a heartbeat's empty list would
     * read as every mode having just been stopped. */
    if (full) useModesStore.getState().setLive(state.modes ?? []);

    useInfoStore.setState((prev) => {
        if (!prev.info) return prev;

        return {
            info: {
                ...useInfoStore.getState().info!,
                ...(state.name !== undefined && {
                    name: state.name,
                }),
                ...(state.cooldown !== undefined && {
                    cooldown: state.cooldown,
                }),
                ...(state.ended !== undefined && {
                    ended: state.ended,
                }),
                ...(state.online !== undefined && {
                    online: state.online,
                }),
                ...(state.status !== undefined && {
                    status: state.status,
                }),
                ...(state.startsAt !== undefined && {
                    startsAt: Number(state.startsAt),
                }),
                ...((state.endsAt !== undefined || full) && {
                    endsAt:
                        state.endsAt !== undefined
                            ? Number(state.endsAt)
                            : null,
                }),
                ...(full && {
                    canvas: {
                        width: state.canvas!.width,
                        height: state.canvas!.height,
                        /* Carried on the same payload as the size, and it has
                         * to be: an expansion changes both at once, and an
                         * image drawn against a stale corner is exactly as
                         * wrong as one drawn against no corner at all. */
                        minX: state.canvas!.minX,
                        minY: state.canvas!.minY,
                    },
                }),
            },
        };
    });

    // An expansion - or a new game starting at a different size - shows up as
    // a canvas size that no longer matches what's rendered. The socket only
    // carries per-pixel deltas, so the only way to pick up the freshly added
    // area is to resync the snapshot: fetchImage() swaps in a correctly sized
    // AppImage and emits "place:reload".
    const resized =
        state.canvas &&
        previous &&
        (previous.canvas.width !== state.canvas.width ||
            previous.canvas.height !== state.canvas.height ||
            /* The corner counts as much as the size: a mode that cuts one
             * side and grows another can land on the same dimensions over a
             * different part of the plane, and the artwork under every pixel
             * would have moved without a single number here changing. */
            canvasCorner(previous.canvas).x !== canvasCorner(state.canvas).x ||
            canvasCorner(previous.canvas).y !== canvasCorner(state.canvas).y);

    // Size alone is not enough: a new season usually keeps the same
    // dimensions, and the server blanks the canvas when it starts one. Without
    // this we would keep painting the finished season's artwork onto a canvas
    // the server has already wiped, until the socket happened to reconnect.
    const restarted =
        state.status === GameStatus.Running &&
        previous?.status !== GameStatus.Running;

    if (resized || restarted) {
        canvasSyncPending = true;
        void resyncCanvas(state.canvas).finally(() => {
            canvasSyncPending = false;
        });
    }

    /* The artwork does not move any more - the canvas moves around it - but
     * the *camera* is aimed in render space, so a canvas whose corner shifted
     * leaves it pointing at whatever slid into that spot. A coordinate draws
     * at `point - corner`, so the shift on screen is `before - after`: the
     * corner moving out by 50 puts every pixel 50 further into the image.
     *
     * Following it is what keeps the view still across a resize which, on a
     * season whose canvas moves every couple of minutes, is the difference
     * between a game and the canvas running away under the cursor mid-stroke.
     *
     * Not on a restart: a new season puts the corner back on the origin from
     * wherever the last one ended, and that difference describes nothing. */
    if (full && previous && !restarted) {
        const before = canvasCorner(previous.canvas);
        const after = canvasCorner(state.canvas);

        if (before.x !== after.x || before.y !== after.y)
            bus.emit("place:shift", {
                x: before.x - after.x,
                y: before.y - after.y,
            });
    }
});

async function resyncCanvas(size?: CanvasSize) {
    await usePlaceStore.getState().fetchImage();

    if (!size) return;

    const image = usePlaceStore.getState().image;
    const stale =
        image && (image.size.x !== size.width || image.size.y !== size.height);

    // fetchImage() de-duplicates concurrent callers, so the call above may
    // have simply joined a fetch that was already in flight from *before* the
    // expansion and resolved with the old snapshot. One retry, now that the
    // previous request has settled, gets the real one.
    if (stale) await usePlaceStore.getState().fetchImage();
}
bus.on("socket:user", (state) => {
    if (state.cooldownUntil !== undefined) {
        /* Deliberately not authoritative: this is what the server knew when
         * the socket came up, not an answer to a placement. It may only
         * extend - a countdown this tab is already running belongs to a
         * placement the server had not necessarily processed yet, and letting
         * an older deadline pull it in would have the client believe it is
         * ready before the server is. */
        useCooldownStore
            .getState()
            .sync(
                Number(state.cooldownUntil),
                state.serverNow === undefined
                    ? undefined
                    : Number(state.serverNow),
            );
    }

    /* Read out here for the same reason `banned` is below: narrowing does
     * not survive into the setState closure. */
    const { role } = state;
    if (role !== undefined) {
        useProfileStore.setState((prev) =>
            prev.user ? { user: { ...prev.user, role } } : prev,
        );
    }

    /* Absent is "not mentioned", which is not "not banned" - the same payload
     * carries nothing but a cooldown on connect. Reading that as an unban
     * would clear a real one on every reconnect.
     *
     * Read out here rather than off `state` inside the updater: narrowing a
     * property does not survive into a closure. */
    const { banned } = state;
    if (banned === undefined) return;

    useProfileStore.setState((prev) => {
        if (!prev.user) return prev;

        return {
            user: {
                ...prev.user,
                /* Zero is how an expiry announces itself - "the ban you had is
                 * over", see BanService's sweep. `isBanned()` reads this field
                 * for truthiness and the string "0" is truthy, so an expiring
                 * ban used to leave the player banned in the UI for the rest
                 * of the session. */
                banned: banned > 0n ? banned.toString() : null,
            },
        };
    });
});
// Incoming pixels can arrive in bursts (e.g. a moderator fill replayed
// pixel-by-pixel, or a busy canvas region), each of which would otherwise
// trigger its own full-texture upload. Write them into the shared pixel
// buffer via setPixelPending() and coalesce the repaint into a
// single flush per animation frame - rAF (rather than a fixed-interval
// throttle) keeps this aligned to actual paint timing and is automatically
// throttled by the browser when the tab is backgrounded.
//
// The image to flush is re-read from the store when the rAF actually fires
// rather than captured at schedule time - usePlaceStore's image can be
// swapped out from under a pending flush (see place.ts's "place:reload"),
// and flushing a stale reference would strand the new image's pending
// pixels undrawn until another one happened to arrive.
let pixelFlushScheduled = false;

function schedulePixelFlush() {
    if (pixelFlushScheduled) return;
    pixelFlushScheduled = true;

    requestAnimationFrame(() => {
        pixelFlushScheduled = false;
        usePlaceStore.getState().image?.flushPending();
    });
}

/**
 * Whether the rendered image still agrees with the canvas the server last told
 * us about.
 *
 * A coordinate no longer changes meaning across an expansion, so this is not
 * about decoding any more - it is about *where the image draws*. Between an
 * expansion broadcast and the snapshot swap that follows it, the store already
 * knows the new window while the image is still the old one, so a pixel landing
 * in the space the expansion added would be drawn at the wrong offset into it.
 * Dropping them costs nothing: the snapshot being fetched is rendered from the
 * server's canvas and already contains them.
 */
function imageMatchesCanvas() {
    const { image } = usePlaceStore.getState();
    const { info } = useInfoStore.getState();

    /* While the canvas is showing a past moment, the displayed image is not
     * the live one - painting incoming pixels onto it would mix the present
     * into history. They are dropped rather than queued: leaving time travel
     * refetches the live snapshot, which already contains every one of them. */
    if (useTimeTravelStore.getState().active) return false;

    if (!image || !info) return false;

    // A resize in flight means the corner on `info` may already have moved
    // past what `image` was drawn against, even while the size still matches
    // (see `canvasSyncPending`'s doc comment) - treat that window the same as
    // a size mismatch and drop until the resync lands.
    if (canvasSyncPending) return false;

    return (
        image.size.x === info.canvas.width &&
        image.size.y === info.canvas.height
    );
}

/**
 * The image and corner offset to draw an incoming pixel/batch/fill against,
 * or null when there's no image yet or it doesn't currently agree with the
 * canvas (see `imageMatchesCanvas`) - in which case the write is dropped.
 *
 * Factored out of the three handlers below rather than repeated in each: all
 * three need exactly this guard-then-corner-lookup, and a fix to either one
 * (as `canvasSyncPending` just was) used to mean finding and updating three
 * copies rather than one.
 */
function currentDrawTarget() {
    const { image } = usePlaceStore.getState();

    if (!image || !imageMatchesCanvas()) return null;

    /* The one conversion on this path, and the only reason the canvas'
     * corner is on the wire at all: what arrives is a coordinate, and an
     * image is indexed from its own top-left. */
    return { image, corner: canvasCorner(useInfoStore.getState().info?.canvas) };
}

bus.on("socket:pixel", ({ x, y, color }) => {
    const target = currentDrawTarget();
    if (!target) return;

    const { image, corner } = target;

    image.setPixelPending(
        new Point(x - corner.x, y - corner.y),
        new AppColor(color),
    );
    schedulePixelFlush();
});
bus.on("socket:batch", ({ pixels }) => {
    const target = currentDrawTarget();
    if (!target) return;

    const { image, corner } = target;

    /* Same pending-buffer path as a single pixel, so a rollback of thousands
     * costs one putImageData and one texture upload rather than one each. */
    for (const { x, y, color } of pixels) {
        image.setPixelPending(
            new Point(x - corner.x, y - corner.y),
            new AppColor(color),
        );
    }

    schedulePixelFlush();
});
bus.on("socket:fill", ({ startX, startY, endX, endY, color }) => {
    const target = currentDrawTarget();
    if (!target) return;

    const { image, corner } = target;

    image.fillRect(
        new Point(startX - corner.x, startY - corner.y),
        new Point(endX - corner.x, endY - corner.y),
        new AppColor(color),
    );
});
