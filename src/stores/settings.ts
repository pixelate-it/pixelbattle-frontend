import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { config } from "@config";

export interface SettingsState {
    snow: boolean;
    cursorMode: "visible" | "smooth-visible" | "hidden";

    toggleSnow: () => void;
    toggleSmoothing: () => void;
}

export const useSettingsStore = create<SettingsState>()(
    persist(
        (set, get) => ({
            ...config.defaults.settings,

            toggleSnow: () => set((state) => ({ snow: !state.snow })),
            toggleSmoothing: () => {
                const { cursorMode } = get();
                if (cursorMode === "visible")
                    set((state) => ({ cursorMode: "smooth-visible" }));
                if (cursorMode === "smooth-visible")
                    set((state) => ({ cursorMode: "hidden" }));
                if (cursorMode === "hidden")
                    set((state) => ({ cursorMode: "visible" }));
            }
        }),
        {
            name: "settings",
            version: 0,
            storage: createJSONStorage(() => localStorage)
        }
    )
);
