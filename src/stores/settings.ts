import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { config } from "@config";

export interface SettingsState {
    snow: boolean;
    smoothing: boolean;

    toggleSnow: () => void;
    toggleSmoothing: () => void;
}

export const useSettingsStore = create<SettingsState>()(
    persist(
        (set, _get) => ({
            ...config.defaults.settings,

            toggleSnow: () => set((state) => ({ snow: !state.snow })),
            toggleSmoothing: () =>
                set((state) => ({ smoothing: !state.smoothing }))
        }),
        {
            name: "settings",
            version: 0,
            storage: createJSONStorage(() => localStorage)
        }
    )
);
