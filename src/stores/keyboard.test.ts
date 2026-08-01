import { describe, it, expect, beforeEach } from "vitest";
/* Through the barrel, not "./keyboard": config.ts imports @utils, which
 * reaches @classes and from there @stores, so entering that cycle at a single
 * store leaves the barrel evaluating a *second* copy of its siblings while
 * config is still mid-initialisation - and the first one to read
 * config.defaults at module scope throws. */
import { useKeyboardStore, useNotificationsStore } from "@stores";
import { KeyEventType } from "@utils";
import { config } from "@config";

const bound = (type: KeyEventType) =>
    useKeyboardStore.getState().keyAliases[type];

/** A key event as the document hands it over, with a spy on preventDefault. */
function press(code: string, type: "keydown" | "keyup" = "keydown") {
    let prevented = false;

    const event = {
        code,
        type,
        preventDefault: () => {
            prevented = true;
        },
    } as KeyboardEvent;

    useKeyboardStore.getState().onEvent(event);

    return () => prevented;
}

describe("useKeyboardStore bind picker", () => {
    beforeEach(() => {
        useKeyboardStore.setState({
            mode: "bind-select",
            bindSelectKey: KeyEventType.COLOR_PICK,
            keyAliases: { ...config.defaults.keyBinds.map },
        });
        useNotificationsStore.setState({ notifications: [] });
    });

    it("binds the key that was pressed", () => {
        const prevented = press("KeyQ");

        expect(bound(KeyEventType.COLOR_PICK)).toBe("KeyQ");
        expect(useKeyboardStore.getState().mode).toBe("enabled");
        /* The activation behaviour of a focused button is the default action of
         * this keydown - left alone, binding Enter re-clicks the button that
         * opened the picker and drops straight back into bind-select. */
        expect(prevented()).toBe(true);
    });

    /* Reaching a bind button by keyboard and activating it with Enter fires
     * keydown (which opens the picker) and then keyup - and the keyup used to
     * be captured as the binding, so the picker answered itself with Enter
     * before the player had pressed anything they meant. */
    it("ignores the release of the keypress that opened it", () => {
        press("Enter", "keyup");

        expect(bound(KeyEventType.COLOR_PICK)).toBe("");
        expect(useKeyboardStore.getState().mode).toBe("bind-select");
    });

    it("cancels on Escape rather than binding it", () => {
        press("Escape");

        expect(bound(KeyEventType.COLOR_PICK)).toBe("");
        expect(useKeyboardStore.getState().mode).toBe("enabled");
    });

    it("refuses a key another action already holds", () => {
        useKeyboardStore.setState({
            keyAliases: {
                ...config.defaults.keyBinds.map,
                [KeyEventType.PUT_PIXEL]: "KeyQ",
            },
        });

        press("KeyQ");

        expect(bound(KeyEventType.COLOR_PICK)).toBe("");
        expect(useKeyboardStore.getState().mode).toBe("enabled");
        expect(useNotificationsStore.getState().notifications).toHaveLength(1);
    });
});
