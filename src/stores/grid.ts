import { create } from "zustand";

export interface GridState {
    /** Whether the 1px pixel grid is drawn over the canvas. */
    visible: boolean;
    toggle: () => void;
}

/* Not persisted, same as heatmap: a reading aid you switch on to line up a
 * placement, not a setting you'd want silently still on next visit. */
export const useGridStore = create<GridState>((set) => ({
    visible: false,
    toggle: () => set((state) => ({ visible: !state.visible })),
}));
