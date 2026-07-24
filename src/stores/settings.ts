import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { config } from "@config";

export interface SettingsState {
    snow: boolean;
    cursorMode: "visible" | "smooth-visible" | "hidden";
    cooldownPosition: "bottom" | "cursor";
    longPressPicker: {
        enabled: boolean;
        durationMs: number;
    };

    toggleSnow: () => void;
    toggleSmoothing: () => void;
    toggleCooldownPosition: () => void;
    toggleLongPressPicker: () => void;
    setLongPressPickerDuration: (durationMs: number) => void;
}

export const useSettingsStore = create<SettingsState>()(
    persist(
        (set) => ({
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
            },
            toggleCooldownPosition: () => {
                const modes: SettingsState["cooldownPosition"][] = [
                    "bottom",
                    "cursor"
                ];

                set((state) => ({
                    cooldownPosition:
                        modes[
                            (modes.indexOf(state.cooldownPosition) + 1) %
                                modes.length
                        ]
                }));
            },
            toggleLongPressPicker: () =>
                set((state) => ({
                    longPressPicker: {
                        ...state.longPressPicker,
                        enabled: !state.longPressPicker.enabled
                    }
                })),
            setLongPressPickerDuration: (durationMs) =>
                set((state) => ({
                    longPressPicker: {
                        ...state.longPressPicker,
                        durationMs: Math.min(
                            Math.max(durationMs, config.longPressPicker.minMs),
                            config.longPressPicker.maxMs
                        )
                    }
                }))
        }),
        {
            name: "settings",
            version: 0,
            storage: createJSONStorage(() => localStorage)
        }
    )
);
