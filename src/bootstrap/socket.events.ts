import { bus } from "@utils/events";
import type { Events } from "@utils/events/types";
import {
    useCooldownStore,
    useInfoStore,
    useModesStore,
    usePlaceStore,
    useProfileStore,
    useTerritoriesStore,
    useTimeTravelStore,
    useWebsocketStore,
} from "@stores";
import { AppColor } from "@classes";
import { GameStatus, type CanvasSize } from "@interfaces";
import { canvasCorner } from "@utils";
import { Point } from "pixi.js";
import { delay } from "es-toolkit";

bus.on("socket:status", (status) => useWebsocketStore.setState({ status }));
bus.on("socket:error", (error) => useWebsocketStore.setState({ error }));
bus.on("socket:reconnect_attempt", (attempts) =>
    useWebsocketStore.setState({ attempts }),
);
bus.on("socket:metrics", (metrics) => useWebsocketStore.setState(metrics));

/**
 * How many canvas-changing resyncs (`resyncCanvas`) are in flight.
 *
 * A resize can move the corner without touching width/height, and size alone
 * is what `imageMatchesCanvas()` used to check - so between the corner moving
 * on `useInfoStore` and the corrected snapshot landing, incoming pixel deltas
 * would keep computing local coordinates against the *old* corner over the
 * *old* image, silently misplacing them for the length of the resync. Tracked
 * here, at the one place that starts and ends a resync, rather than by
 * comparing corners on the image itself, which has none to compare.
 *
 * A count, not a flag: two resizes in quick succession each start one, and
 * the first to finish used to clear the flag while the second was still out.
 */
let syncsPending = 0;

/**
 * Live writes that arrived while a resync was in flight, replayed once the
 * last one lands.
 *
 * They used to be dropped, on the grounds that the snapshot being fetched
 * already held them - which it does not: the snapshot is the server's last
 * render, and anything published after that render and before the fetch was
 * in neither. Kept as coordinates, not render positions, so they replay
 * correctly onto whatever window the resync ends on.
 */
let deferred: (() => void)[] = [];

/**
 * Whether the last window change was resynced without a moment to cover -
 * learnt by HTTP (`info:canvas`) rather than from a broadcast. The broadcast
 * that follows then compares equal and would start nothing; this is what
 * makes it resync once more, against its own timestamp.
 */
let unanchored = false;

/** How often, and how patiently, a resync retries a snapshot that is stale. */
const RESYNC_ATTEMPTS = 5;
const RESYNC_RETRY_MS = 500;

/**
 * Starts a resync that holds live writes back until it lands - for a canvas
 * whose window or contents changed under the image (a resize, a new season).
 *
 * `notBefore` is the server-clock moment the snapshot must be complete up to:
 * the broadcast that announced the change, which the server sends only after
 * rendering the changed canvas.
 */
function blockingResync(size: CanvasSize | undefined, notBefore?: number) {
    syncsPending++;

    void resyncCanvas(size, notBefore).finally(() => {
        if (--syncsPending > 0) return;

        const writes = deferred;
        deferred = [];
        for (const write of writes) write();
    });
}

/**
 * Takes a new canvas window into the info store, and resyncs and moves the
 * camera if it moved the canvas.
 *
 * Shared by the socket's broadcast and by anything that learns of a window
 * by its own request (an admin's expansion answering before its broadcast):
 * whichever arrives first has to be the one that resyncs. It used to be the
 * broadcast only, so an HTTP answer that got there first wrote the new window
 * into the store, the broadcast then compared it against itself, and nothing
 * resynced - every live pixel was dropped against an image of the old size
 * until the socket next reconnected.
 */
function applyWindow(
    next: CanvasSize,
    { restarted, notBefore }: { restarted: boolean; notBefore?: number },
) {
    const previous = useInfoStore.getState().info?.canvas;

    useInfoStore.setState((prev) =>
        prev.info
            ? {
                  info: {
                      ...prev.info,
                      /* Carried with the size, and it has to be: an
                       * expansion changes both at once, and an image drawn
                       * against a stale corner is exactly as wrong as one
                       * drawn against no corner at all. */
                      canvas: {
                          width: next.width,
                          height: next.height,
                          minX: next.minX,
                          minY: next.minY,
                      },
                  },
              }
            : prev,
    );

    // An expansion - or a new game starting at a different size - shows up as
    // a canvas size that no longer matches what's rendered. The socket only
    // carries per-pixel deltas, so the only way to pick up the freshly added
    // area is to resync the snapshot: fetchImage() swaps in a correctly sized
    // AppImage and emits "place:reload".
    const resized =
        previous !== undefined &&
        (previous.width !== next.width ||
            previous.height !== next.height ||
            /* The corner counts as much as the size: a mode that cuts one
             * side and grows another can land on the same dimensions over a
             * different part of the plane, and the artwork under every pixel
             * would have moved without a single number here changing. */
            canvasCorner(previous).x !== canvasCorner(next).x ||
            canvasCorner(previous).y !== canvasCorner(next).y);

    if (resized || restarted) {
        blockingResync(next, notBefore);
        unanchored = notBefore === undefined;
    } else if (unanchored && notBefore !== undefined) {
        /* The window arrived by HTTP first and its resync could not ask for
         * a snapshot covering any moment; the broadcast for the same window
         * can, and is the only thing left that will. */
        unanchored = false;
        blockingResync(next, notBefore);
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
     * wherever the last one ended, and that difference describes nothing.
     * Nor while time travel shows a frame of its own corner: the camera is
     * aimed against that one, and leaving moves it back. */
    const travel = useTimeTravelStore.getState();
    const framed = travel.active && travel.corner !== null;
    if (previous && !restarted && !framed) {
        const before = canvasCorner(previous);
        const after = canvasCorner(next);

        if (before.x !== after.x || before.y !== after.y)
            bus.emit("place:shift", {
                x: before.x - after.x,
                y: before.y - after.y,
            });
    }
}

bus.on("info:canvas", (canvas) => applyWindow(canvas, { restarted: false }));

/* Subscribed: the snapshot is retaken against the subscription, so that it
 * and the stream meet with nothing between them. Not blocking - the image is
 * the same size, and `AppImage`'s own journal replays what lands meanwhile. */
bus.on("socket:subscribed", ({ serverNow }) => {
    void usePlaceStore.getState().fetchImage({ notBefore: serverNow });
});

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
                /* What the page otherwise only knew from `GET /game` at load:
                 * a tab left open across a season change kept the old
                 * season's id, its time range (the timeline scrubbed it
                 * against the new recording) and its tags setting. Absent
                 * on a heartbeat, and from a backend that predates them. */
                ...(full &&
                    state.id !== undefined && {
                        id: state.id.toString(),
                        startedAt:
                            state.startedAt !== undefined
                                ? Number(state.startedAt)
                                : null,
                        endedAt:
                            state.endedAt !== undefined
                                ? Number(state.endedAt)
                                : null,
                    }),
                ...(full &&
                    state.tagsEnabled !== undefined && {
                        tagsEnabled: state.tagsEnabled,
                    }),
            },
        };
    });

    // Size alone is not enough: a new season usually keeps the same
    // dimensions, and the server blanks the canvas when it starts one. Without
    // this we would keep painting the finished season's artwork onto a canvas
    // the server has already wiped, until the socket happened to reconnect.
    // A different game id says the same, and says it even when the status
    // did not visibly change - a season ending and the next starting between
    // two broadcasts this client saw.
    const newGame =
        state.id !== undefined &&
        previous !== null &&
        state.id.toString() !== previous.id;
    const restarted =
        newGame ||
        (state.status === GameStatus.Running &&
            previous?.status !== GameStatus.Running);

    /* The rest of a new season's settings - its mode configs above all - are
     * still only in `GET /game`. One request per season change. */
    if (newGame) void useInfoStore.getState().fetchInfo(true);

    if (full)
        applyWindow(state.canvas!, {
            restarted,
            notBefore: state.serverNow,
        });
});

/**
 * Retakes the snapshot until it describes the canvas the server just
 * announced.
 *
 * It used to try at most twice, and only when the size was wrong - so a
 * server still serving its last render (one in flight when the resize landed)
 * left every client on an image of the old size, dropping every live pixel
 * until the socket next reconnected, up to fifteen minutes. A corner-only
 * change was never retried at all. `notBefore` covers both: the snapshot
 * must be complete up to the broadcast, which the server sends only after
 * rendering the new canvas.
 */
async function resyncCanvas(size?: CanvasSize, notBefore?: number) {
    for (let attempt = 1; attempt <= RESYNC_ATTEMPTS; attempt++) {
        const shown = await usePlaceStore.getState().fetchImage({ notBefore });

        /* Time travel answers false and is not a failure - leaving it
         * refetches the live canvas anyway. */
        if (useTimeTravelStore.getState().active) return;

        const image = usePlaceStore.getState().image;
        const matches =
            !size ||
            (image !== null &&
                image.size.x === size.width &&
                image.size.y === size.height);

        if (shown && matches) return;

        await delay(RESYNC_RETRY_MS * attempt);
    }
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
 * Such writes are held back (`deferred`) and replayed once the resync lands.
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
    // (see `syncsPending`'s doc comment) - treat that window the same as a
    // size mismatch and hold back until the resync lands.
    if (syncsPending > 0) return false;

    return (
        image.size.x === info.canvas.width &&
        image.size.y === info.canvas.height
    );
}

/**
 * The image and corner offset to draw an incoming pixel/batch/fill against,
 * or null when there's no image yet or it doesn't currently agree with the
 * canvas (see `imageMatchesCanvas`) - in which case the write is not drawn,
 * and `retry` is kept to replay once a resync in flight lands.
 *
 * Factored out of the three handlers below rather than repeated in each: all
 * three need exactly this guard-then-corner-lookup, and a fix to either one
 * used to mean finding and updating three copies rather than one.
 */
function currentDrawTarget(retry: () => void) {
    const { image } = usePlaceStore.getState();

    if (!image || !imageMatchesCanvas()) {
        /* Not while showing the past: leaving time travel refetches the
         * live canvas, and that is not a resync this queue would drain on. */
        if (syncsPending > 0 && !useTimeTravelStore.getState().active)
            deferred.push(retry);

        return null;
    }

    /* The one conversion on this path, and the only reason the canvas'
     * corner is on the wire at all: what arrives is a coordinate, and an
     * image is indexed from its own top-left. */
    return {
        image,
        corner: canvasCorner(useInfoStore.getState().info?.canvas),
    };
}

function drawPixel({ x, y, color }: Events["socket:pixel"]) {
    const target = currentDrawTarget(() => drawPixel({ x, y, color }));
    if (!target) return;

    const { image, corner } = target;

    image.setPixelPending(
        new Point(x - corner.x, y - corner.y),
        new AppColor(color),
    );
    schedulePixelFlush();
}

function drawBatch({ pixels }: Events["socket:batch"]) {
    const target = currentDrawTarget(() => drawBatch({ pixels }));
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
}

function drawFill(fill: Events["socket:fill"]) {
    const target = currentDrawTarget(() => drawFill(fill));
    if (!target) return;

    const { image, corner } = target;
    const { startX, startY, endX, endY, color } = fill;

    /* The wire's end is exclusive - the server paints `x < endX` - and
     * `fillRect` takes an inclusive corner. Passed through raw, every client
     * painted one more column and one more row than the server had, in the
     * fill's colour, until its next snapshot. */
    image.fillRect(
        new Point(startX - corner.x, startY - corner.y),
        new Point(endX - 1 - corner.x, endY - 1 - corner.y),
        new AppColor(color),
    );
}

bus.on("socket:pixel", drawPixel);
bus.on("socket:batch", drawBatch);
bus.on("socket:fill", drawFill);

/* Territories: the socket carries who holds what the moment it changes, and
 * the map is reloaded whenever there is a stretch it may have missed - a new
 * connection (anything sent while down is gone) or a new season (the map is
 * another game's). The store ignores all of it while nobody is watching. */
bus.on("socket:territory", (update) =>
    useTerritoriesStore.getState().applyUpdate(update),
);
bus.on("socket:subscribed", () => useTerritoriesStore.getState().resync());
bus.on("socket:state", ({ id }) => {
    const map = useTerritoriesStore.getState().map;
    if (id !== undefined && map && map.game !== id.toString())
        useTerritoriesStore.getState().resync();
});
