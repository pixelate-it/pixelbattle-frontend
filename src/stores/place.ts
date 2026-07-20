import { Point } from "pixi.js";
import { create } from "zustand";
import { AppFetch, AppImage } from "@classes";
import { PlaceContainer } from "@place-internal";
import { bus } from "@utils/events";
import { t } from "./locale";
import { config } from "@config";

export interface PlaceState {
    image: AppImage | null;
    container: PlaceContainer | null;
    isLoading: boolean;
    error: string | null;

    fetchImage: () => Promise<void>;
    setContainer: (container: PlaceContainer | null) => void;
}

export const usePlaceStore = create<PlaceState>((set, get) => ({
    image: null,
    container: null,
    isLoading: true,
    error: null,
    fetchImage: async () => {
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
            const HTMLimage = await AppFetch.pixels();
            const processedImage = AppImage.fromImage(HTMLimage, false);

            set({ image: processedImage, isLoading: false });
        } catch (error) {
            console.error("Failed to fetch place image:", error);

            const placeholder = await AppImage.placeholder(
                new Point(
                    config.defaults.worldSize.x,
                    config.defaults.worldSize.y
                ),
                t("Технические неполадки")
            );

            set({
                image: placeholder,
                error: "Failed to load image",
                isLoading: false
            });
        }
    },
    setContainer: (container) => set({ container })
}));
