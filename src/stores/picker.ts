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
    toggle: (key) =>
        set((state) => ({
            isEnabled: {
                ...state.isEnabled,
                [key]: !state.isEnabled[key]
            }
        })),
    disablePickModes: () =>
        set((state) => ({
            isEnabled: {
                ...state.isEnabled,
                color: false,
                profile: false
            }
        })),
    subOnKeyboard: () => {
        bus.on("place:key_down", ({ key }) => {
            if (key === KeyEventType.TOGGLE_LOCK) {
                get().toggle("lock");
            }
        });
    }
}));
