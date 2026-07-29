import { create } from "zustand";

export interface HeatmapState {
    /** Whether the contested-pixel overlay is drawn over the canvas. */
    visible: boolean;
    toggle: () => void;
    hide: () => void;
}

/* Deliberately not persisted: it dims the artwork, so it should be something
 * you turn on to look at rather than a setting you forget is on. */
export const useHeatmapStore = create<HeatmapState>((set) => ({
    visible: false,
    toggle: () => set((state) => ({ visible: !state.visible })),
    hide: () => set({ visible: false }),
}));
