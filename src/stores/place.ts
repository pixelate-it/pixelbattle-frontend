import { create } from "zustand";
import { AppFetch, AppImage } from "@classes";
import { PlaceContainer } from "@place-internal";
import { bus } from "@utils/events";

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

        try {
            if (image) {
                image.update(await AppFetch.pixels());
                bus.emit("place:reload", image);
                return;
            }

            set({ isLoading: true, error: null });

            const HTMLimage = await AppFetch.pixels();
            const processedImage = AppImage.fromImage(HTMLimage, false);

            set({
                image: processedImage,
                isLoading: false
            });
        } catch (error) {
            console.error("Failed to fetch place image:", error);

            set({
                error: "Failed to load image",
                isLoading: false
            });
        }
    },
    setContainer: (container) => set({ container })
}));
