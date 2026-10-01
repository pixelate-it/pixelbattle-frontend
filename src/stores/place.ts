import { Point } from "pixi.js";
import { create } from "zustand";
import { delay } from "es-toolkit";
import { AppFetch } from "@classes/AppFetch";
import { AppImage } from "@classes/AppImage";
import { PlaceContainer } from "@place-internal";
import { bus } from "@utils/events";
import { dedupeInflight } from "@utils";
import { config } from "@config";
import { useTimeTravelStore } from "./timetravel";

export interface PlaceState {
    image: AppImage | null;
    container: PlaceContainer | null;
    isLoading: boolean;
    error: string | null;

    /**
     * Resolves to whether the live canvas is now what's on screen.
     *
     * Most callers are "the canvas may have changed" signals and have nothing
     * to do with the answer. Leaving time travel does: it is the one caller
     * for which a snapshot that never landed leaves a *wrong* canvas on
     * screen - the past, under a readout saying "Сейчас" - rather than merely
     * a stale one.
     */
    fetchImage: () => Promise<boolean>;
    setContainer: (container: PlaceContainer | null) => void;
}

// Home's mount effect and bootstrap()'s initial Promise.all both call
// fetchImage() independently (Home fires first on purpose, so the fetch
// starts before the lazily-imported bootstrap chunk even downloads) - when
// image is still null for both, they'd otherwise race to decode the same
// snapshot twice. Track the in-flight call so a second caller awaits it
// instead of starting a redundant fetch.
const fetchImageInflight = dedupeInflight<boolean>();

/**
 * How hard a reload tries before giving up, and how long it waits between.
 *
 * `GET /pixels.png` is rate limited to three requests per three seconds, and
 * they are spent by ordinary use rather than by abuse: the socket refetches on
 * every open, an expansion refetches, and each trip in and out of history
 * refetches too. A 429 answers an <img> as a load error, which used to be
 * caught, logged and forgotten - so the one caller that cannot survive it,
 * leaving time travel, silently kept showing the past. The wait is longer than
 * the limiter's own window so the retry is not spent on the same refusal.
 */
const RELOAD_ATTEMPTS = 3;
const RELOAD_RETRY_MS = 3200;

export const usePlaceStore = create<PlaceState>((set, get) => ({
    image: null,
    container: null,
    isLoading: true,
    error: null,
    fetchImage: () => fetchImageInflight(() => doFetchImage(set, get)),
    setContainer: (container) => set({ container }),
}));

async function doFetchImage(
    set: (partial: Partial<PlaceState>) => void,
    get: () => PlaceState,
): Promise<boolean> {
    const { image } = get();

    if (image) {
        /* A live snapshot must not land on a canvas showing the past. Every
         * caller of this is a "the canvas may have changed" signal - the socket
         * opening, an expansion, a season starting - and each one repaints. The
         * socket's own open is the one that showed: it lands a second or two
         * after a "?ts=" link has drawn its moment, so a shared view of the
         * past appeared and then reverted to the present on its own.
         *
         * Guarded here rather than at the callers because the same check has to
         * cover the race - a fetch already in flight when time travel starts
         * resolves after it - and because the next caller added would not know
         * to ask. close() clears `active` before it refetches, so returning to
         * the present still works. */
        for (let attempt = 1; attempt <= RELOAD_ATTEMPTS; attempt++) {
            if (useTimeTravelStore.getState().active) return false;

            /* Live pixels keep landing in this image for as long as the
             * request is out, and the snapshot it brings back predates them -
             * update() replays what was recorded here on top of it. */
            const journaled = get().image ?? image;
            journaled.beginJournal();

            try {
                const next = await AppFetch.pixels();

                if (useTimeTravelStore.getState().active) return false;

                /* Re-read rather than reuse the reference taken before the
                 * await: a resized frame swaps the store's AppImage, and
                 * comparing against the one that was current when this started
                 * would redraw into a canvas nothing is rendering any more. */
                const current = get().image ?? image;

                // AppImage sizes its pixel buffer once, at construction, and
                // update() redraws within those bounds - so a canvas that grew
                // (an admin expansion) would be silently cropped. Build a fresh
                // AppImage at the new dimensions and swap it in instead;
                // "place:reload" is what rebinds the Pixi texture and the
                // viewport's world size to whichever instance is now current.
                const resized =
                    next.width !== current.size.x ||
                    next.height !== current.size.y;

                const reloaded = resized
                    ? AppImage.fromImage(next, false)
                    : current.update(next);

                if (resized) set({ image: reloaded });

                bus.emit("place:reload", reloaded);
                return true;
            } catch (error) {
                console.error("Failed to reload place image:", error);

                if (attempt < RELOAD_ATTEMPTS) await delay(RELOAD_RETRY_MS);
            } finally {
                // A no-op after update(), which consumes the journal itself.
                journaled.endJournal();
            }
        }

        return false;
    }

    set({ isLoading: true, error: null });

    try {
        // Don't cache-bust the very first load, so the request can be
        // served from the preload hint in index.html instead of the
        // browser downloading the same image twice.
        const HTMLimage = await AppFetch.pixels(false);
        const processedImage = AppImage.fromImage(HTMLimage, false);

        set({ image: processedImage, isLoading: false });
        return true;
    } catch (error) {
        console.error("Failed to fetch place image:", error);

        const placeholder = await AppImage.placeholder(
            new Point(config.defaults.worldSize.x, config.defaults.worldSize.y),
        );

        set({
            image: placeholder,
            error: "Failed to load image",
            isLoading: false,
        });

        // The placeholder is a canvas, not *the* canvas.
        return false;
    }
}
