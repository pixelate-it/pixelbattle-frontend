import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { clamp } from "es-toolkit";
import { config } from "@config";

export interface SettingsState {
    snow: boolean;
    cursorMode: "visible" | "smooth-visible" | "hidden";
    cooldownPosition: "bottom" | "cursor";
    longPressPicker: {
        enabled: boolean;
        durationMs: number;
    };
    /**
     * How fast the zoom keybinds move, as a factor per second held.
     *
     * A factor rather than a step, because zoom is multiplicative - see
     * `config.zoom.keyboard`.
     */
    zoomSpeed: number;

    toggleSnow: () => void;
    toggleSmoothing: () => void;
    toggleCooldownPosition: () => void;
    toggleLongPressPicker: () => void;
    setLongPressPickerDuration: (durationMs: number) => void;
    setZoomSpeed: (speed: number) => void;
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
                    "hidden",
                ];

                set((state) => ({
                    cursorMode:
                        modes[
                            (modes.indexOf(state.cursorMode) + 1) % modes.length
                        ],
                }));
            },
            toggleCooldownPosition: () => {
                const modes: SettingsState["cooldownPosition"][] = [
                    "bottom",
                    "cursor",
                ];

                set((state) => ({
                    cooldownPosition:
                        modes[
                            (modes.indexOf(state.cooldownPosition) + 1) %
                                modes.length
                        ],
                }));
            },
            toggleLongPressPicker: () =>
                set((state) => ({
                    longPressPicker: {
                        ...state.longPressPicker,
                        enabled: !state.longPressPicker.enabled,
                    },
                })),
            setLongPressPickerDuration: (durationMs) =>
                set((state) => ({
                    longPressPicker: {
                        ...state.longPressPicker,
                        durationMs: Math.min(
                            Math.max(durationMs, config.longPressPicker.minMs),
                            config.longPressPicker.maxMs,
                        ),
                    },
                })),
            /* Clamped here rather than at the slider: the value is persisted,
             * so a bound that moves in a later build would otherwise leave a
             * stored speed outside the range the UI can even show. */
            setZoomSpeed: (speed) =>
                set({
                    zoomSpeed: clamp(
                        speed,
                        config.zoom.keyboard.minSpeed,
                        config.zoom.keyboard.maxSpeed,
                    ),
                }),
        }),
        {
            name: "settings",
            version: 0,
            storage: createJSONStorage(() => localStorage),
        },
    ),
);
