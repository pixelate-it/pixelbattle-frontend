import { KeyEventType } from "@utils";
import { bus } from "@utils/events";
import { create } from "zustand";

export interface PickerState {
    isEnabled: {
        color: boolean;
        profile: boolean;
        lock: boolean;
    };
    toggle: (key: keyof PickerState["isEnabled"]) => void;
    disablePickModes: () => void;
    subOnKeyboard: () => void;
}

export const usePickerStore = create<PickerState>((set, get) => ({
    isEnabled: { color: false, profile: false, lock: false },
    /**
     * `color` and `profile` are what the *next* click on the canvas does, and a
     * click only does one thing - so they are one choice, not two switches.
     *
     * Both used to be settable at once, and the canvas resolved the tie by
     * checking `profile` first: the eyedropper lit up, took no colour, and
     * went out again along with it. Turning the other one off here means the
     * bar can only ever show the mode that will actually run.
     *
     * `lock` is unrelated - it is about the camera, not about the click - and
     * composes with either.
     */
    toggle: (key) =>
        set((state) => {
            const next = !state.isEnabled[key];

            if (key === "lock")
                return { isEnabled: { ...state.isEnabled, lock: next } };

            return {
                isEnabled: {
                    ...state.isEnabled,
                    color: key === "color" ? next : false,
                    profile: key === "profile" ? next : false,
                },
            };
        }),
    disablePickModes: () =>
        set((state) => ({
            isEnabled: {
                ...state.isEnabled,
                color: false,
                profile: false,
            },
        })),
    subOnKeyboard: () => {
        bus.on("place:key_down", ({ key }) => {
            if (key === KeyEventType.TOGGLE_LOCK) {
                get().toggle("lock");
            }
        });
    },
}));
