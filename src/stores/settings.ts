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
                const modes: SettingsState["cursorMode"][] = [
                    "visible",
                    "smooth-visible",
                    "hidden"
                ];

                set((state) => ({
                    cursorMode:
                        modes[
                            (modes.indexOf(state.cursorMode) + 1) % modes.length
                        ]
                }));
            }
        }),
        {
            name: "settings",
            version: 0,
            storage: createJSONStorage(() => localStorage)
        }
    )
);
