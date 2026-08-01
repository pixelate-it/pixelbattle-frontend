import { config } from "@config";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bus } from "@utils/events";
import {
    ClientNotificationMap,
    KeyEventNames,
    KeyEventType,
    KeyEventValues,
    type PlaceKeyEvent
} from "@utils";
import { useNotificationsStore } from "./notifications";

export type KeyboardMode = "bind-select" | "disabled" | "enabled";

export interface KeyboardStore {
    mode: KeyboardMode;
    bindSelectKey: KeyEventType | null;
    keyAliases: Record<KeyEventType, string>;

    setEnable: (value: boolean) => void;
    clearBinds: () => void;
    selectKey: (keyType: KeyEventType) => void;
    onEvent: (event: KeyboardEvent) => void;
    onSelfEvent: (event: PlaceKeyEvent) => void;
    addEventListeners: () => void;
    removeEventListeners: () => void;
    addIntegrations: () => void;
    removeIntegrations: () => void;
}

export const useKeyboardStore = create<KeyboardStore>()(
    persist(
        (set, get) => ({
            mode: "disabled",
            bindSelectKey: KeyEventType.COLOR_PICK,
            keyAliases: config.defaults.keyBinds.map,
            setEnable(isKeyBindsEnable) {
                set({
                    mode: isKeyBindsEnable ? "enabled" : "disabled"
                });
            },
            selectKey(keyType) {
                const { bindSelectKey, keyAliases, mode } = get();

                if (bindSelectKey === keyType && mode === "bind-select")
                    set({
                        mode: "enabled",
                        bindSelectKey: keyType,
                        keyAliases: {
                            ...keyAliases,
                            [keyType]: config.defaults.keyBinds.map[keyType]
                        }
                    });
                else
                    set({
                        mode: "bind-select",
                        bindSelectKey: keyType
                    });
            },
            clearBinds() {
                set({
                    keyAliases: config.defaults.keyBinds.map
                });
            },
            onEvent(event) {
                const { mode, bindSelectKey, keyAliases } = get();
                const { code, type } = event;

                if (mode === "bind-select" && bindSelectKey != null) {
                    /* Only the press. The release was being captured too, and
                     * the release that ends the keypress which *opened* this
                     * mode belongs to the button, not to the binding: reaching
                     * a bind button by keyboard and activating it with Enter
                     * therefore bound Enter, every time, before the player had
                     * pressed anything they meant. */
                    if (type !== "keydown") return;

                    /* Escape backs out. Binding it would be a one-way door -
                     * it is the key every other dialog here closes on, so a
                     * player who hits it to cancel would instead be left with
                     * a binding they cannot cancel out of. */
                    if (code === "Escape") {
                        set({ mode: "enabled" });
                        return;
                    }

                    /* A focused button's activation behaviour is the default
                     * action of this very keydown, so without this, binding
                     * Enter (or Space) immediately re-clicked the button that
                     * opened the picker and dropped us straight back into
                     * bind-select - which is what then read the *new* binding
                     * as a duplicate and blamed the player for it. */
                    event.preventDefault();

                    if (Object.values(keyAliases).includes(code)) {
                        const { addNotification } =
                            useNotificationsStore.getState();

                        addNotification({
                            ...ClientNotificationMap.KeyboardSettingsRepeat,
                            type: "error"
                        });

                        set({
                            mode: "enabled"
                        });
                        return;
                    }

                    set({
                        keyAliases: {
                            ...keyAliases,
                            [bindSelectKey]: code
                        },
                        mode: "enabled"
                    });
                } else if (mode === "enabled") {
                    const aliasValues = Object.values(keyAliases);
                    const aliasKeys = Object.keys(keyAliases);

                    const answer = aliasValues
                        .filter((key) => key === code)
                        .map((value) => aliasKeys[aliasValues.indexOf(value)])
                        .map(
                            (keyEventTypeName) =>
                                KeyEventValues[
                                    KeyEventNames.indexOf(keyEventTypeName)
                                ]
                        );
                    if (answer[0] === undefined) return;

                    if (type === "keydown")
                        bus.emit("place:key_down", {
                            shiftKey: false,
                            key: answer[0] as KeyEventType
                        });
                    else
                        bus.emit("place:key_up", {
                            shiftKey: false,
                            key: answer[0] as KeyEventType
                        });
                }
            },
            onSelfEvent(_) {
                // if (event.key === KeyEventType.TOGGLE_COLOR_PICK)
                //     usePickerStore.getState().toggle("color");
                // if (event.key === KeyEventType.TOGGLE_PROFILE_PICK)
                //     usePickerStore.getState().toggle("profile");
            },
            addEventListeners() {
                const { onEvent } = get();
                document.addEventListener("keydown", onEvent);
                document.addEventListener("keyup", onEvent);
            },
            removeEventListeners() {
                const { onEvent } = get();
                document.removeEventListener("keydown", onEvent);
                document.removeEventListener("keyup", onEvent);
            },
            addIntegrations() {
                bus.on("place:key_down", get().onSelfEvent);
            },
            removeIntegrations() {
                bus.off("place:key_down", get().onSelfEvent);
            }
        }),
        {
            name: "keyboard",
            onRehydrateStorage(state) {
                if (
                    Object.keys(state.keyAliases).length !=
                    Object.keys(config.defaults.keyBinds.map).length
                ) {
                    state.keyAliases = {
                        ...config.defaults.keyBinds.map,
                        ...state.keyAliases
                    };
                }
            }
        }
    )
);
