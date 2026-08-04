import { config } from "@config";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bus } from "@utils/events";
import {
    ClientNotificationMap,
    KeyEventType,
    type PlaceKeyEvent,
} from "@utils";
import { useNotificationsStore } from "./notifications";

export type KeyboardMode = "bind-select" | "disabled" | "enabled";

/**
 * Codes currently held down, so a key that is already down cannot act again
 * until it has been released.
 *
 * `event.repeat` says the same thing and is checked too, but only the browser
 * can be relied on for it - and this is the difference between one press being
 * one pixel and a held key placing one every cooldown for as long as the
 * player leans on it, which is an autoclicker the game is handing out. Held
 * state, not app state, so it lives here rather than in the store.
 */
const held = new Set<string>();

/* A window that loses focus mid-press never delivers the keyup - the key would
 * stay "held" forever and stop working. Alt-tabbing away is a release. */
const releaseAll = () => held.clear();

/**
 * Input types that are pressed rather than typed into.
 *
 * A palette swatch is an `<input type="radio">` and keeps focus after it is
 * clicked, so treating every `<input>` as a text field would mean picking a
 * colour with the mouse silently switched the keybinds off until the player
 * clicked somewhere else.
 */
const PRESSED_INPUTS = new Set([
    "button",
    "checkbox",
    "color",
    "file",
    "image",
    "radio",
    "range",
    "reset",
    "submit",
]);

/**
 * Whether this keystroke belongs to something the player is typing into.
 *
 * The listeners are on `document`, because a keybind has to work with the
 * canvas under the mouse and nothing focused at all. The cost is that they also
 * see every character typed into a field: naming a tag, entering a hex colour,
 * setting a stencil's coordinates. Each of those was also a pixel placed, a
 * colour taken, or a profile opened - "e" in a name is the eyedropper, and the
 * pixel it placed cost a cooldown the player never spent.
 */
function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;

    if (target.isContentEditable) return true;

    switch (target.tagName) {
        case "TEXTAREA":
        case "SELECT":
            return true;
        case "INPUT":
            return !PRESSED_INPUTS.has(
                (target as HTMLInputElement).type.toLowerCase(),
            );
        default:
            return false;
    }
}

/**
 * Brings a stored set of bindings onto the current one.
 *
 * Rebuilt from the defaults rather than merged into them, so an action added
 * since the binds were saved gets its slot - and so that an alias filed under
 * an enum *name* is carried back to the number it belongs to. The bind picker
 * used to hand over `KeyEventType[3]`, which is the enum's reverse mapping and
 * therefore the string "PROFILE_PICK": every binding made through it was
 * stored under a key that nothing looks up, and so never once fired. Anyone
 * who set a keybind before that was fixed has one saved, and this is what
 * spares them setting them all again.
 */
export function normalizeAliases(
    stored: Partial<Record<string, string>> | undefined,
): Record<KeyEventType, string> {
    const aliases: Record<number, string> = {
        ...config.defaults.keyBinds.map,
    };

    for (const [slot, code] of Object.entries(stored ?? {})) {
        if (!code) continue;

        const type = Number.isNaN(Number(slot))
            ? KeyEventType[slot as keyof typeof KeyEventType]
            : Number(slot);

        // An action that no longer exists simply drops out.
        if (typeof type === "number" && type in aliases) aliases[type] = code;
    }

    return aliases;
}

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
                    mode: isKeyBindsEnable ? "enabled" : "disabled",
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
                            [keyType]: config.defaults.keyBinds.map[keyType],
                        },
                    });
                else
                    set({
                        mode: "bind-select",
                        bindSelectKey: keyType,
                    });
            },
            clearBinds() {
                set({
                    keyAliases: config.defaults.keyBinds.map,
                });
            },
            onEvent(event) {
                const { mode, bindSelectKey, keyAliases } = get();
                const { code, type } = event;

                /* One press is one action. A held key repeats about thirty
                 * times a second, and every repeat used to be a placement:
                 * fast enough to place on every cooldown for as long as the
                 * key is leaned on - an autoclicker the game hands out - and
                 * fast enough to pass the server's twenty messages a second,
                 * which closes the socket as a rate-limit breach and takes the
                 * rest of the session with it.
                 *
                 * Both the browser's own flag and our record of what is down:
                 * the flag is the browser's to set, and this must not depend
                 * on it. */
                /* Before the typing guard below, and unconditionally: a key
                 * pressed over the canvas and released after focus has moved
                 * into a field still has to be recorded as released, or it
                 * stays "held" and never works again. */
                if (type === "keyup") held.delete(code);

                if (isTypingTarget(event.target)) return;

                if (type !== "keyup") {
                    if (event.repeat || held.has(code)) return;
                    held.add(code);
                }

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
                        /* And it goes no further. The settings this picker
                         * lives in are inside a modal, which closes on Escape
                         * from its own listener on `window` - so backing out of
                         * a binding took the whole panel with it. This listener
                         * is on `document`, which bubbles first. */
                        event.stopPropagation();
                        event.preventDefault();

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
                            type: "error",
                        });

                        set({
                            mode: "enabled",
                        });
                        return;
                    }

                    set({
                        keyAliases: {
                            ...keyAliases,
                            [bindSelectKey]: code,
                        },
                        mode: "enabled",
                    });
                } else if (mode === "enabled") {
                    /* An alias is stored under the numeric KeyEventType, so the
                     * action a code is bound to is the entry's own key.
                     *
                     * This used to walk the alias values into KeyEventNames and
                     * back out through KeyEventValues, which is a round trip a
                     * numeric enum cannot survive: Object.keys on one returns
                     * its numeric keys *and* its names, so the lookup landed in
                     * the reverse half of the table and produced the name
                     * "PUT_PIXEL" where every listener compares against the
                     * number 1. Nothing matched, and no keybind did anything. */
                    const bound = Object.entries(keyAliases).find(
                        ([, alias]) => alias === code,
                    );
                    if (!bound) return;

                    const key = Number(bound[0]) as KeyEventType;

                    if (type === "keydown")
                        bus.emit("place:key_down", {
                            shiftKey: false,
                            key,
                        });
                    else
                        bus.emit("place:key_up", {
                            shiftKey: false,
                            key,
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
                window.addEventListener("blur", releaseAll);
            },
            removeEventListeners() {
                const { onEvent } = get();
                document.removeEventListener("keydown", onEvent);
                document.removeEventListener("keyup", onEvent);
                window.removeEventListener("blur", releaseAll);
                releaseAll();
            },
            addIntegrations() {
                bus.on("place:key_down", get().onSelfEvent);
            },
            removeIntegrations() {
                bus.off("place:key_down", get().onSelfEvent);
            },
        }),
        {
            name: "keyboard",
            /* Curried, and it matters: `onRehydrateStorage` is handed the
             * state as it stands *before* the stored one is read, and what it
             * returns is the callback that runs after. Written as a plain
             * function - which it was - it only ever inspected the defaults,
             * and its return value was discarded, so the merge it was supposed
             * to perform never happened at all. */
            onRehydrateStorage: () => (state) => {
                if (!state) return;

                state.keyAliases = normalizeAliases(state.keyAliases);
            },
        },
    ),
);
