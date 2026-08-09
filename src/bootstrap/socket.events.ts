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
import { canvasOrigin } from "@utils";
import { Point } from "pixi.js";

bus.on("socket:status", (status) => useWebsocketStore.setState({ status }));
bus.on("socket:error", (error) => useWebsocketStore.setState({ error }));
bus.on("socket:reconnect_attempt", (attempts) =>
    useWebsocketStore.setState({ attempts }),
);
bus.on("socket:metrics", (metrics) => useWebsocketStore.setState(metrics));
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
                         * to be: an expansion changes both at once, and a
                         * stencil converted against a stale origin is exactly
                         * as wrong as one never converted at all. */
                        originX: state.canvas!.originX,
                        originY: state.canvas!.originY,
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
            previous.canvas.height !== state.canvas.height);

    // Size alone is not enough: a new season usually keeps the same
    // dimensions, and the server blanks the canvas when it starts one. Without
    // this we would keep painting the finished season's artwork onto a canvas
    // the server has already wiped, until the socket happened to reconnect.
    const restarted =
        state.status === GameStatus.Running &&
        previous?.status !== GameStatus.Running;

    if (resized || restarted) void resyncCanvas(state.canvas);

    /* The origin is exactly how far the artwork moved: a canonical point sits
     * at `canonical + origin`, so a change in the origin is the shift every
     * pixel on screen just took. Following it keeps the camera on the same art
     * across a resize instead of leaving it staring at whatever slid into that
     * spot - which, on a season whose canvas is resized every couple of
     * minutes, is the canvas running away from under the cursor mid-stroke.
     *
     * Not on a restart: a new season resets the origin to zero from wherever
     * the last one ended, and that difference describes nothing. */
    if (full && previous && !restarted) {
        const before = canvasOrigin(previous.canvas);
        const after = canvasOrigin(state.canvas);

        if (before.x !== after.x || before.y !== after.y)
            bus.emit("place:shift", {
                x: after.x - before.x,
                y: after.y - before.y,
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
 * Whether the rendered image still agrees with the size the server last told
 * us about.
 *
 * Pixel ids are `y * width + x`, so they only decode correctly against the
 * width they were numbered with. Between an expansion broadcast and the
 * snapshot swap that follows it, the store already knows the new size while
 * the image is still the old one - decoding there would scatter pixels at the
 * wrong coordinates. Dropping them costs nothing: the snapshot being fetched
 * is rendered from the server's canvas and already contains them.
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

    return (
        image.size.x === info.canvas.width &&
        image.size.y === info.canvas.height
    );
}

bus.on("socket:pixel", ({ id, color }) => {
    const place = usePlaceStore.getState();

    if (place.image && imageMatchesCanvas()) {
        const sizex = place.image.size.x;
        place.image.setPixelPending(
            new Point(id % sizex, (id / sizex) | 0),
            new AppColor(color),
        );
        schedulePixelFlush();
    }
});
bus.on("socket:batch", ({ pixels }) => {
    const place = usePlaceStore.getState();

    /* Same pending-buffer path as a single pixel, so a rollback of thousands
     * costs one putImageData and one texture upload rather than one each. */
    if (!place.image || !imageMatchesCanvas()) return;

    const sizex = place.image.size.x;

    for (const { id, color } of pixels) {
        place.image.setPixelPending(
            new Point(id % sizex, (id / sizex) | 0),
            new AppColor(color),
        );
    }

    schedulePixelFlush();
});
bus.on("socket:fill", ({ startX, startY, endX, endY, color }) => {
    const place = usePlaceStore.getState();

    // Coordinates rather than ids, but a fill can still overrun an image that
    // has not caught up to a shrunken-looking canvas - same resync applies.
    if (place.image && imageMatchesCanvas()) {
        place.image.fillRect(
            new Point(startX, startY),
            new Point(endX, endY),
            new AppColor(color),
        );
    }
});
