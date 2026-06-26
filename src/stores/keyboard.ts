import { config } from "@config";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bus } from "@utils/events";
import { KeyEventNames, KeyEventType, KeyEventValues } from "@utils";

export type KeyboardMode = "bind-select" | "disabled" | "enabled";

export interface KeyboardStore {
    mode: KeyboardMode;
    bindSelectKey: KeyEventType;
    keyAliases: Record<KeyEventType, string>;

    setEnable: (value: boolean) => void;
    clearBinds: () => void;
    selectKey: (keyType: KeyEventType) => void;
    onEvent: (event: KeyboardEvent) => void;
    addEventListeners: () => void;
    removeEventListeners: () => void;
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
                set({
                    mode: "bind-select",
                    bindSelectKey: keyType
                });
            },
            clearBinds() {
                set({
                    keyAliases: config.defaults.keyBinds.map
                });
                console.log("CLEAR");
            },
            onEvent(event) {
                const { mode, bindSelectKey, keyAliases } = get();
                const { code, type } = event;

                if (mode === "bind-select") {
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
                    if (answer.length === 0) return;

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
            addEventListeners() {
                const { onEvent } = get();
                document.addEventListener("keydown", onEvent);
                document.addEventListener("keyup", onEvent);
            },
            removeEventListeners() {
                const { onEvent } = get();
                document.removeEventListener("keydown", onEvent);
                document.removeEventListener("keyup", onEvent);
            }
        }),
        {
            name: "keyboard"
        }
    )
);
