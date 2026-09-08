import { KeyEventType } from "@utils";
import { bus } from "@utils/events";
import { create } from "zustand";

export interface PickerState {
    isEnabled: {
        color: boolean;
        profile: boolean;
        lock: boolean;
        /**
         * Moderator+ only (enforced where it's read, in useCooldownStore.start() -
         * this flag alone decides nothing). Skips the client-side placement
         * cooldown entirely, on top of the shorter timing staff already get by
         * default - see config.cooldown.staff.
         */
        bypassCooldown: boolean;
    };
    toggle: (key: keyof PickerState["isEnabled"]) => void;
    disablePickModes: () => void;
    subOnKeyboard: () => void;
    /**
     * Undoes `subOnKeyboard`.
     *
     * `PlaceApp` is (re)constructed on every mount of `<Place>` and calls
     * `subOnKeyboard` from its constructor - without a matching unsubscribe
     * from `destroy()`, navigating away and back would leave the previous
     * `place:key_down` listener registered, so the lock keybind fires once
     * per accumulated listener instead of once per press.
     */
    unsubOnKeyboard: () => void;
}

export const usePickerStore = create<PickerState>((set, get) => {
    const onKeyDown = ({ key }: { key: KeyEventType }) => {
        if (key === KeyEventType.TOGGLE_LOCK) {
            get().toggle("lock");
        }
    };

    return {
        isEnabled: {
            color: false,
            profile: false,
            lock: false,
            bypassCooldown: false,
        },
        /**
         * `color` and `profile` are what the *next* click on the canvas does, and a
         * click only does one thing - so they are one choice, not two switches.
         *
         * Both used to be settable at once, and the canvas resolved the tie by
         * checking `profile` first: the eyedropper lit up, took no color, and
         * went out again along with it. Turning the other one off here means the
         * bar can only ever show the mode that will actually run.
         *
         * `lock` and `bypassCooldown` are unrelated - neither is about what the
         * next click does - and compose with either pick mode.
         */
        toggle: (key) =>
            set((state) => {
                const next = !state.isEnabled[key];

                if (key === "lock" || key === "bypassCooldown")
                    return { isEnabled: { ...state.isEnabled, [key]: next } };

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
            // Idempotent: dropping any previous registration of this exact
            // handler before adding it back means a remount can never leave
            // two copies bound at once.
            bus.off("place:key_down", onKeyDown);
            bus.on("place:key_down", onKeyDown);
        },
        unsubOnKeyboard: () => {
            bus.off("place:key_down", onKeyDown);
        },
    };
});
