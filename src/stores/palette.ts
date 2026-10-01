import { create } from "zustand";
import { persist } from "zustand/middleware";
import { AppColor } from "@classes/AppColor";
import { config } from "@config";
import { useModesStore } from "./modes";

export interface PaletteState {
    colors: AppColor[];
    selected: AppColor;

    isDefaultColors: () => boolean;
    isDefaultColor: (color: AppColor) => boolean;

    setCurrentColor: (color: AppColor) => void;
    addColor: (color: AppColor) => void;
    addAndSelect: (color: AppColor) => void;
    removeColor: (color: AppColor) => void;
    reset: () => void;
}

export const usePaletteStore = create<PaletteState>()(
    persist(
        (set, get) => ({
            colors: config.defaults.colors.palette.colors,
            selected: config.defaults.colors.palette.selected,
            isDefaultColors() {
                const defaults = config.defaults.colors.palette.colors;
                const colors = get().colors;

                return (
                    colors.length === defaults.length &&
                    colors.every((c, i) => c.equals(defaults[i]))
                );
            },
            isDefaultColor: (color: AppColor) => {
                return config.defaults.colors.palette.colors.some((c) =>
                    c.equals(color),
                );
            },
            setCurrentColor: (color: AppColor) => {
                set({ selected: color });
            },
            addColor: (color: AppColor) => {
                set((state) => ({
                    colors: [...state.colors, color],
                }));
            },
            addAndSelect: (color: AppColor) => {
                const state = get();
                const isColorInPalette = state.colors.some((c) =>
                    c.equals(color),
                );

                if (!isColorInPalette) {
                    set({
                        colors: [...state.colors, color],
                        selected: color,
                    });
                } else {
                    set({ selected: color });
                }
            },
            removeColor: (color: AppColor) => {
                set((state) => {
                    const filteredColors = state.colors.filter(
                        (c) => !c.equals(color),
                    );
                    // Only a removed selection needs replacing; removing
                    // some other swatch leaves the player's choice alone.
                    const newSelected = state.selected.equals(color)
                        ? (filteredColors.at(-1) ?? state.selected)
                        : state.selected;

                    return {
                        colors: filteredColors,
                        selected: newSelected,
                    };
                });
            },
            reset: () => {
                set({
                    colors: config.defaults.colors.palette.colors,
                    selected: config.defaults.colors.palette.selected,
                });
            },
        }),
        {
            name: "palette",
            version: 0,
            storage: {
                getItem: (name) => {
                    const str = localStorage.getItem(name);
                    if (!str) return null;

                    const parsed = JSON.parse(str);

                    return {
                        ...parsed,
                        state: {
                            ...parsed.state,
                            selected: new AppColor(parsed.state.selected),
                            colors: parsed.state.colors.map(
                                (hex: string) => new AppColor(hex),
                            ),
                        },
                    };
                },
                setItem: (name, value) => {
                    const state = {
                        ...value,
                        state: {
                            ...value.state,
                            selected: value.state.selected.toHex(),
                            colors: value.state.colors.map((color) =>
                                color.toHex(),
                            ),
                        },
                    };

                    localStorage.setItem(name, JSON.stringify(state));
                },
                removeItem: (name) => localStorage.removeItem(name),
            },
            //storage: createJSONStorage(() => localStorage),
        },
    ),
);

/* One AppColor per season color rather than one per call: `activeColor` is
 * read on the pointer's animation frame, and a fresh object every frame is a
 * lot of garbage for a value that changes when somebody clicks a swatch. */
let cached: { value: number; color: AppColor } | null = null;

/**
 * The color a placement actually uses.
 *
 * The player's own selection, unless the season restricts its palette - then
 * it is whichever of the season's colors they picked. Two layers rather than
 * one written over the other, so that a restriction never reaches the
 * persisted store; see `ModesStore.seasonColor`.
 *
 * Everything that places, previews or tints by "the selected color" has to go
 * through this. Reading `usePaletteStore().selected` directly means placing a
 * color the season will refuse while the bar shows something else.
 */
export function activeColor(): AppColor {
    const season = useModesStore.getState().seasonColor;
    if (season === null) return usePaletteStore.getState().selected;

    if (cached?.value !== season)
        cached = { value: season, color: new AppColor(season) };

    return cached.color;
}
