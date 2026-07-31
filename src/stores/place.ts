import { Point } from "pixi.js";
import { create } from "zustand";
import { AppFetch, AppImage } from "@classes";
import { PlaceContainer } from "@place-internal";
import { bus } from "@utils/events";
import { config } from "@config";
import { useTimeTravelStore } from "./timetravel";

export interface PlaceState {
    image: AppImage | null;
    container: PlaceContainer | null;
    isLoading: boolean;
    error: string | null;

    fetchImage: () => Promise<void>;
    setContainer: (container: PlaceContainer | null) => void;
}

// Home's mount effect and bootstrap()'s initial Promise.all both call
// fetchImage() independently (Home fires first on purpose, so the fetch
// starts before the lazily-imported bootstrap chunk even downloads) - when
// image is still null for both, they'd otherwise race to decode the same
// snapshot twice. Track the in-flight call so a second caller awaits it
// instead of starting a redundant fetch.
let inflight: Promise<void> | null = null;

export const usePlaceStore = create<PlaceState>((set, get) => ({
    image: null,
    container: null,
    isLoading: true,
    error: null,
    fetchImage: () => {
        if (inflight) return inflight;

        inflight = doFetchImage(set, get).finally(() => {
            inflight = null;
        });
        return inflight;
    },
    setContainer: (container) => set({ container }),
}));

async function doFetchImage(
    set: (partial: Partial<PlaceState>) => void,
    get: () => PlaceState,
) {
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
        if (useTimeTravelStore.getState().active) return;

        try {
            const next = await AppFetch.pixels();

            if (useTimeTravelStore.getState().active) return;

            // AppImage sizes its backing canvas once, at construction, and
            // update() redraws within those bounds - so a canvas that grew
            // (an admin expansion) would be silently cropped. Build a fresh
            // AppImage at the new dimensions and swap it in instead;
            // "place:reload" is what rebinds the Pixi texture and the
            // viewport's world size to whichever instance is now current.
            const resized =
                next.width !== image.size.x || next.height !== image.size.y;

            const reloaded = resized
                ? AppImage.fromImage(next, false)
                : image.update(next);

            if (resized) set({ image: reloaded });

            bus.emit("place:reload", reloaded);
        } catch (error) {
            console.error("Failed to reload place image:", error);
        }
        return;
    }

    set({ isLoading: true, error: null });

    try {
        // Don't cache-bust the very first load, so the request can be
        // served from the preload hint in index.html instead of the
        // browser downloading the same image twice.
        const HTMLimage = await AppFetch.pixels(false);
        const processedImage = AppImage.fromImage(HTMLimage, false);

        set({ image: processedImage, isLoading: false });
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
    }
}
