import { create } from "zustand";
import { throttle } from "es-toolkit";
import { AppFetch, type HistoryFrame } from "@classes/AppFetch";
import { AppImage } from "@classes/AppImage";
import type { ErrorResponse } from "@interfaces";
import { bus } from "@utils/events";
import { canvasCorner, type Corner } from "@utils/coordinates";
import { serverNow } from "@utils/serverClock";
import { useInfoStore } from "./info";
import { ClientNotificationMap } from "@utils/notificationMap";
import { writeHistoryParam } from "@utils/viewParams";
import { useHeatmapStore } from "./heatmap";
import { useNotificationsStore } from "./notifications";
import { usePlaceStore } from "./place";

export interface TimeTravelState {
    /** Whether the canvas is showing a past moment rather than the present. */
    active: boolean;
    /** Season bounds the scrubber runs between, in epoch ms. */
    from: number;
    to: number;
    /** The moment currently on screen. */
    at: number;
    isLoading: boolean;
    /**
     * Why the last seek did not render, or null. `rate_limited` is the
     * server's render budget (see `RATE_LIMIT_RETRY_MAX_MS`), worth telling
     * apart because it clears on its own and the seek is retried.
     */
    error: "failed" | "rate_limited" | null;
    /**
     * Where the frame on screen starts on the plane, or null for the live
     * corner. A past moment's window is its own - see `displayedCorner`.
     */
    corner: Corner | null;

    open: (from: number, to: number) => void;
    seek: (at: number) => void;
    close: () => Promise<void>;
}

/* The scrubber emits a value per pointer move; without this every one of them
 * would become a request.
 *
 * Throttled rather than debounced, and at a rate the server will actually
 * serve: `GET /pixels/history.png` allows ten requests per five seconds, and a
 * pure debounce bounds nothing above that - clicking a stepper, or holding
 * one, produces a settled value every time and so a request every time. At 600
 * this is at most ~8 per five seconds however hard the controls are worked,
 * with the leading edge keeping the first move immediate and the trailing edge
 * making sure the moment finally landed on is the one rendered. */
const SEEK_THROTTLE_MS = 600;

/**
 * Guards against an earlier seek resolving after a later one.
 *
 * Not made redundant by the throttle below: that bounds how often a request
 * goes out, and says nothing about the order two in-flight responses come
 * back.
 */
let generation = 0;

/**
 * How long to wait before retrying a seek the server refused with
 * `ReplaySessionInvalidated`.
 *
 * That error means a moderator's rollback compacted the recording out from
 * under the cursor `history()` was using - a race that has already resolved
 * by the time anyone could react to it (the backend drops the stale cursor
 * the instant the compaction finishes), so a near-immediate retry against a
 * freshly opened cursor is expected to succeed rather than racing again.
 */
const REPLAY_INVALIDATED_RETRY_DELAY_MS = 250;

/**
 * The longest a seek refused with `RateLimit` waits before its one retry.
 *
 * The backend budgets history renders by the time they take - per address,
 * and over everybody - because an uncached moment is a replay of the season
 * on the thread the game runs on. It answers 429 with `details.after` ("12
 * seconds"), which this honours up to here; past it the scrubber would sit
 * silent for so long that the player's next move is the better retry.
 */
const RATE_LIMIT_RETRY_MAX_MS = 30_000;

/** `details.after` from a RateLimit refusal, in ms, or null if unreadable. */
function retryAfterMs(error: Partial<ErrorResponse>): number | null {
    const after = error.details?.after;
    const seconds = typeof after === "string" ? parseInt(after) : NaN;

    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

/**
 * Puts the moment on the URL beside the camera's `x`/`y`/`zoom`, so a view of
 * the past is as shareable as a view of the present.
 *
 * `replaceState`, like the camera's own writer: scrubbing is one continuous
 * gesture, and a history entry per position would bury whatever page the
 * visitor arrived from under hundreds of steps.
 */
function syncUrl(at: number | null) {
    if (typeof window === "undefined") return;

    const query = writeHistoryParam(at, window.location.search);
    if (query === window.location.search) return;

    // Carries the entry's own state through, for the same reason PlaceApp's
    // camera writer does - see @utils/history.
    window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${query}`,
    );
}

/**
 * Drops `?ts=` from the address bar, leaving every other param alone.
 *
 * For a link that named a moment we are not going to show - one stamped at or
 * after the present, which is the live canvas and not a frame - so the URL
 * stops advertising a view the page is not in.
 */
export function clearHistoryUrl() {
    syncUrl(null);
}

/**
 * The corner of the canvas that is on screen: the frame's while time travel
 * is showing one, the live canvas' otherwise.
 *
 * Every conversion between a render position on screen and a coordinate goes
 * through this - hovering, the readout, a shared link, picking a colour, a
 * stencil, a snapshot selection. (Not the live canvas' bounds, which describe
 * where a pixel may be placed, nor stored stencil positions, which were saved
 * against the live corner.)
 * They used to read the live corner whatever was showing, so on a season whose
 * canvas had moved since the moment being shown, every one of them was off by
 * however far it had moved: the readout named the wrong pixel, the hover
 * fetched a different one, and a copied link opened somewhere else.
 */
export function displayedCorner(): Corner {
    const { active, corner } = useTimeTravelStore.getState();
    if (active && corner) return corner;

    return canvasCorner(useInfoStore.getState().info?.canvas);
}

/**
 * Applies `update` and moves the camera with the displayed corner, the way a
 * resize does - the camera is aimed in render space, so a frame drawn from a
 * different corner would otherwise put a different part of the plane under it.
 */
function moveCorner(update: () => void) {
    const before = displayedCorner();
    update();
    const after = displayedCorner();

    if (before.x !== after.x || before.y !== after.y)
        bus.emit("place:shift", {
            x: before.x - after.x,
            y: before.y - after.y,
        });
}

export const useTimeTravelStore = create<TimeTravelState>((set) => ({
    active: false,
    from: 0,
    to: 0,
    at: 0,
    isLoading: false,
    error: null,
    corner: null,

    open: (from, to) => {
        /* The heatmap is a *view* of the canvas that replaces it, and the only
         * one the server keeps is the live one - counted from every placement
         * of the season so far, with no way to ask what it looked like an hour
         * ago. Left on, it went on showing the whole season's heat over a
         * canvas from the middle of it: the frame changed underneath and the
         * colors did not, which reads as history simply not working here. */
        useHeatmapStore.getState().hide();

        set({ active: true, from, to, at: to, error: null });
    },

    seek: (at) => {
        // Set eagerly, fetched on the throttle: the readout and the slider
        // follow the pointer, only the request is rationed.
        set({ at, isLoading: true });

        loadMoment(at);
    },

    close: async () => {
        loadMoment.cancel();

        // Invalidates any in-flight seek so it cannot repaint the past.
        generation++;
        moveCorner(() =>
            set({ active: false, isLoading: false, error: null, corner: null }),
        );

        // Back in the present, so the link should be one too.
        syncUrl(null);

        /* Back to the present. fetchImage() re-reads the live canvas, and
         * every pixel the socket delivered while history was showing was
         * dropped rather than queued - this is what makes them reappear.
         * Only if the snapshot covers this moment, though: the server's image
         * is its last render, up to a second behind, and a placement dropped
         * here after that render was in neither it nor anything to come. */
        const shown = await usePlaceStore
            .getState()
            .fetchImage({ notBefore: serverNow() });

        /* Everything above is bookkeeping; this is the only step that puts the
         * present back on screen, and it can fail - `/pixels.png` allows three
         * requests per three seconds, which a few trips in and out of history
         * spend on their own. It used to be a console line, and what the
         * player was left with was the past still painted on the canvas, the
         * readout saying "Сейчас" over it, and pixels they could place onto a
         * frame from three days ago.
         *
         * Re-entering history during the retries answers `false` as well, and
         * that one is not a failure - the canvas is showing what was asked
         * for. */
        if (!shown && !useTimeTravelStore.getState().active) {
            /* A notification rather than the panel's own error line: that one
             * belongs to a seek, and it would be left sitting under a timeline
             * the player is no longer using with no way to dismiss it. */
            useNotificationsStore.getState().addNotification({
                ...ClientNotificationMap.HistoryReturnFailed,
                type: "error",
            });
        }
    },
}));

/**
 * Fetches and shows one moment, at most once per SEEK_THROTTLE_MS.
 *
 * `cancel()` is what `close()` reaches for, so a seek that has not fired yet
 * cannot repaint the past a frame after we returned to the present.
 */
const loadMoment = throttle((at: number) => {
    const ticket = ++generation;
    const { setState, getState } = useTimeTravelStore;

    const attempt = async (retried: boolean) => {
        try {
            const frame = await AppFetch.history(at);

            /* A slower earlier request must not paint over a newer one, and
             * closing mid-flight must not resurrect history. */
            if (ticket !== generation || !getState().active) return;

            show(frame);
            setState({ isLoading: false, error: null });

            /* Written where the fetch is, not where `at` is set: the scrubber
             * emits a value per pointer move, and this way the URL only records
             * positions actually rendered. */
            syncUrl(at);
        } catch (error) {
            if (ticket !== generation) return;

            /* Retried once, silently, rather than shown to the player: this
             * is the one failure here that is not really a failure of the
             * request but of timing, and it has already cleared by the time
             * a human could read an error line and press anything. Anything
             * else - a genuine 404/500, a network drop - falls through to the
             * existing message below same as before. */
            if (
                !retried &&
                (error as Partial<ErrorResponse>)?.code ===
                    "ReplaySessionInvalidated"
            ) {
                await new Promise((resolve) =>
                    setTimeout(resolve, REPLAY_INVALIDATED_RETRY_DELAY_MS),
                );
                if (ticket !== generation) return;
                return attempt(true);
            }

            /* The render budget, not a failure of the moment: said as such,
             * and the same moment tried once more when the server says the
             * budget will have room. A newer seek in the meantime supersedes
             * it through `generation`, same as any other. */
            if ((error as Partial<ErrorResponse>)?.code === "RateLimit") {
                setState({ isLoading: false, error: "rate_limited" });

                const wait = retryAfterMs(error as Partial<ErrorResponse>);
                if (retried || wait === null || wait > RATE_LIMIT_RETRY_MAX_MS)
                    return;

                await new Promise((resolve) => setTimeout(resolve, wait));
                if (ticket !== generation || !getState().active) return;

                setState({ isLoading: true });
                return attempt(true);
            }

            setState({ isLoading: false, error: "failed" });
        }
    };

    void attempt(false);
}, SEEK_THROTTLE_MS);

/** Swaps a historical frame in as the displayed canvas. */
function show({ image: frame, corner }: HistoryFrame) {
    /* Before the image swap, which re-renders: the corner and the frame have
     * to change together or the first paint reads one against the other. */
    moveCorner(() => useTimeTravelStore.setState({ corner }));

    const place = usePlaceStore.getState();
    const image = place.image;

    /* A past moment can be smaller than the present one - the canvas grows
     * during a season - so the backing AppImage is rebuilt whenever the size
     * differs, exactly as an expansion does. */
    const resized =
        !image || frame.width !== image.size.x || frame.height !== image.size.y;

    const next = resized
        ? AppImage.fromImage(frame, false)
        : image.update(frame);

    if (resized) usePlaceStore.setState({ image: next });

    bus.emit("place:reload", next);
}
