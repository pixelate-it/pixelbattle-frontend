import { create } from "zustand";
import { Point } from "pixi.js";
import type { PixelInfo } from "@interfaces";
import { AppFetch } from "@classes/AppFetch";
import { canvasCorner, fromRender } from "@utils";
import { useInfoStore } from "./info";

export interface CoordinatesState {
    /**
     * Where the pointer is **in the rendered image**, not the pixel's own
     * coordinate.
     *
     * Deliberately so, and worth knowing before changing it: `(-1, -1)` is the
     * sentinel for "nothing hovered", and that only works because an image
     * genuinely starts at its own `(0, 0)`. A *coordinate* of `(-1, -1)` is an
     * ordinary pixel on any season expanded left or up, so storing coordinates
     * here would make one pixel of the canvas permanently unhoverable.
     *
     * Converted to a coordinate where it leaves for somewhere that outlives
     * this canvas - the readout, a shared link, the pixel lookup.
     */
    coordinates: Point;
    info: PixelInfo | "loading" | null;

    removeCoordinates: () => void;
    fetchInfo: () => Promise<void>;
}

/**
 * Whether the pointer has moved on since this lookup was sent.
 *
 * Nothing cancels a request in flight - `fetchInfoDebounced.cancel()` only
 * stops one that has not been made yet - so a response can arrive after the
 * pointer left the canvas entirely, or after it settled on a different pixel
 * and that pixel's own answer already landed. Writing it anyway put the
 * readout back on screen against `(-1, -1)`, which `Coordinates` renders as a
 * live coordinate because `info` being non-null is what it reads as "hovering
 * something".
 */
function isStale(get: () => CoordinatesState, sentFor: Point) {
    return !get().coordinates.equals(sentFor);
}

export const useCoordinatesStore = create<CoordinatesState>((set, get) => ({
    coordinates: new Point(-1, -1),
    info: null,
    removeCoordinates: () => {
        set({ coordinates: new Point(-1, -1), info: null });
    },
    fetchInfo: async () => {
        const { coordinates } = get();

        if (coordinates.x === -1) return;

        set({ info: "loading" });

        try {
            const pixelInfo = await AppFetch.getPixel(
                fromRender(
                    coordinates,
                    canvasCorner(useInfoStore.getState().info?.canvas),
                ),
            );

            if (isStale(get, coordinates)) return;

            set({ info: pixelInfo });
        } catch (error) {
            console.error("Failed to fetch pixel info:", error);

            if (isStale(get, coordinates)) return;

            set({ info: null });
        }
    },
}));
