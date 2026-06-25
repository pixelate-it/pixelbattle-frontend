import { config } from "@config";
import { KeyEventType } from "@utils/events/types";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bus } from "@utils/events";

export type KeyboardMode = "bind-select" | "disabled" | "enabled";

export interface KeyboardStore {
    mode: KeyboardMode;
    bindSelectKey: KeyEventType;
    keyAliases: Record<KeyEventType, string>;

    setEnable: (value: boolean) => void;
    selectKey: (keyType: KeyEventType) => void;
    onEvent: (event: KeyboardEvent) => void;
    addEventListeners: () => void;
    remEventListeners: () => void;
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
                    const keys = Object.keys(keyAliases);
                    const values = Object.values(keyAliases);
                    if (values.indexOf(code) === -1) return;
                    if (type === "keydown")
                        bus.emit("place:key_down", {
                            shiftKey: false,
                            key: keys[
                                values.indexOf(code) as any
                            ] as any as KeyEventType
                        });
                    else
                        bus.emit("place:key_up", {
                            shiftKey: false,
                            key: keys[
                                values.indexOf(code) as any
                            ] as any as KeyEventType
                        });
                }
            },
            addEventListeners() {
                const { onEvent } = get();
                document.addEventListener("keydown", onEvent);
                document.addEventListener("keyup", onEvent);
            },
            remEventListeners() {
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
