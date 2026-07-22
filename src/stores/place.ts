import { Point } from "pixi.js";
import { create } from "zustand";
import { AppFetch, AppImage } from "@classes";
import { PlaceContainer } from "@place-internal";
import { bus } from "@utils/events";
import { config } from "@config";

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
    setContainer: (container) => set({ container })
}));

async function doFetchImage(
    set: (partial: Partial<PlaceState>) => void,
    get: () => PlaceState
) {
    const { image } = get();

    if (image) {
        try {
            image.update(await AppFetch.pixels());
            bus.emit("place:reload", image);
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
            new Point(config.defaults.worldSize.x, config.defaults.worldSize.y)
        );

        set({
            image: placeholder,
            error: "Failed to load image",
            isLoading: false
        });
    }
}
