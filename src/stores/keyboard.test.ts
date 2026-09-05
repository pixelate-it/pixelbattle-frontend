import { describe, it, expect, beforeEach, afterEach } from "vitest";
/* Through the barrel, not "./keyboard": config.ts imports @utils, which
 * reaches @classes and from there @stores, so entering that cycle at a single
 * store leaves the barrel evaluating a *second* copy of its siblings while
 * config is still mid-initialisation - and the first one to read
 * config.defaults at module scope throws. */
import {
    normalizeAliases,
    useKeyboardStore,
    useNotificationsStore,
} from "@stores";
import { KeyEventType, type PlaceKeyEvent } from "@utils";
import { bus } from "@utils/events";
import { config } from "@config";

const bound = (type: KeyEventType) =>
    useKeyboardStore.getState().keyAliases[type];

/** A key event as the document hands it over, with spies on what it cancels. */
function press(
    code: string,
    type: "keydown" | "keyup" = "keydown",
    repeat = false,
    target: EventTarget | null = null,
) {
    const cancelled = { default: false, propagation: false };

    const event = {
        code,
        type,
        repeat,
        target,
        preventDefault: () => {
            cancelled.default = true;
        },
        stopPropagation: () => {
            cancelled.propagation = true;
        },
    } as unknown as KeyboardEvent;

    useKeyboardStore.getState().onEvent(event);

    return cancelled;
}

/** A field of the given kind, as the event's `target` would report it. */
function field(tag: "input" | "textarea", type?: string) {
    const element = document.createElement(tag);
    if (type && element instanceof HTMLInputElement) element.type = type;

    return element;
}

describe("useKeyboardStore bind picker", () => {
    beforeEach(() => {
        useKeyboardStore.setState({
            mode: "bind-select",
            bindSelectKey: KeyEventType.COLOR_PICK,
            keyAliases: { ...config.defaults.keyBinds.map },
        });
        useNotificationsStore.setState({ notifications: [] });
        /* Tearing the input layer down releases every key it thinks is held -
         * a press in one test is never released, and the store (rightly)
         * ignores a second press of a key that is already down. */
        useKeyboardStore.getState().removeEventListeners();
    });

    it("binds the key that was pressed", () => {
        const cancelled = press("KeyQ");

        expect(bound(KeyEventType.COLOR_PICK)).toBe("KeyQ");
        expect(useKeyboardStore.getState().mode).toBe("enabled");
        /* The activation behaviour of a focused button is the default action of
         * this keydown - left alone, binding Enter re-clicks the button that
         * opened the picker and drops straight back into bind-select. */
        expect(cancelled.default).toBe(true);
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
        const cancelled = press("Escape");

        expect(bound(KeyEventType.COLOR_PICK)).toBe("");
        expect(useKeyboardStore.getState().mode).toBe("enabled");
        /* And the settings modal around the picker does not also close on it -
         * backing out of a binding used to take the whole panel with it. */
        expect(cancelled.propagation).toBe(true);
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

describe("normalizeAliases", () => {
    /* The bind picker handed `selectKey` the enum's reverse mapping - the name
     * - so every binding ever made was stored under a key nothing looks up.
     * Anyone who set one before that was fixed has this in their browser. */
    it("carries a name-keyed binding back to its action", () => {
        const aliases = normalizeAliases({
            PROFILE_PICK: "KeyB",
            "1": "KeyQ",
        });

        expect(aliases[KeyEventType.PROFILE_PICK]).toBe("KeyB");
        expect(aliases[KeyEventType.PUT_PIXEL]).toBe("KeyQ");
    });

    it("gives an action added since the binds were saved its slot", () => {
        const aliases = normalizeAliases({ "1": "KeyQ" });

        expect(Object.keys(aliases)).toEqual(
            Object.keys(config.defaults.keyBinds.map),
        );
    });

    it("drops a binding for an action that no longer exists", () => {
        const aliases = normalizeAliases({ "1": "KeyQ", "99": "KeyZ" });

        expect(Object.values(aliases)).not.toContain("KeyZ");
    });
});

describe("useKeyboardStore dispatch", () => {
    const fired: PlaceKeyEvent[] = [];

    beforeEach(() => {
        fired.length = 0;
        bus.on("place:key_down", (event) => fired.push(event));

        useKeyboardStore.setState({
            mode: "enabled",
            keyAliases: {
                ...config.defaults.keyBinds.map,
                [KeyEventType.PUT_PIXEL]: "KeyQ",
            },
        });
        // See above: releases whatever the previous test left held down.
        useKeyboardStore.getState().removeEventListeners();
    });

    afterEach(() => bus.all.clear());

    /* The resolution used to walk the alias back through KeyEventNames and
     * KeyEventValues, which a numeric enum cannot survive - Object.keys on one
     * returns its numbers *and* its names, so the lookup landed in the reverse
     * half of the table and emitted the string "PUT_PIXEL" where every listener
     * compares against the number. No keybind did anything at all. */
    it("emits the action the key is bound to", () => {
        press("KeyQ");

        expect(fired).toEqual([
            { shiftKey: false, key: KeyEventType.PUT_PIXEL },
        ]);
    });

    it("ignores a key bound to nothing", () => {
        press("KeyZ");

        expect(fired).toEqual([]);
    });

    /* A held key repeats about thirty times a second. Every repeat was a
     * placement, and past the server's twenty messages a second the socket is
     * closed as a rate-limit breach - which this client does not reconnect on,
     * so holding the place key cost the rest of the session. */
    it("ignores auto-repeat", () => {
        press("KeyQ", "keydown", true);

        expect(fired).toEqual([]);
    });

    /* And without trusting the browser to set that flag: leaning on the key is
     * otherwise a placement every cooldown for as long as it is held, which is
     * an autoclicker the game hands out. */
    it("ignores a press of a key that is already down", () => {
        press("KeyQ");
        press("KeyQ");
        press("KeyQ");

        expect(fired).toHaveLength(1);
    });

    it("acts again once the key has been released", () => {
        press("KeyQ");
        press("KeyQ", "keyup");
        press("KeyQ");

        expect(fired).toHaveLength(2);
    });

    /* The listeners are on `document`, because a keybind has to work with the
     * canvas under the mouse and nothing focused at all - so they also saw
     * every character typed into a field. Naming a tag placed a pixel per
     * matching letter, each one spending a cooldown the player never chose to
     * spend. */
    it("ignores a key typed into a text field", () => {
        press("KeyQ", "keydown", false, field("input", "text"));
        press("KeyQ", "keydown", false, field("textarea"));

        expect(fired).toEqual([]);
    });

    /* A palette swatch is an <input type="radio"> and keeps focus after it is
     * clicked. Treating every <input> as a text field would mean picking a
     * color with the mouse silently switched the keybinds off. */
    it("still acts with a palette swatch focused", () => {
        press("KeyQ", "keydown", false, field("input", "radio"));

        expect(fired).toHaveLength(1);
    });

    /* A key pressed over the canvas and released after focus moved into a field
     * still has to be recorded as released, or it stays "held" for good. */
    it("records the release of a key let go over a text field", () => {
        press("KeyQ");
        press("KeyQ", "keyup", false, field("input", "text"));
        press("KeyQ");

        expect(fired).toHaveLength(2);
    });

    /* A window that loses focus mid-press never delivers the keyup, and an
     * action that runs *while* its key is down (zooming) only lets go on
     * `place:key_up` - so forgetting the key silently was a canvas that kept
     * zooming with nothing held and no key left to press to stop it. */
    it("announces a release for every key still held when the window blurs", () => {
        const released: PlaceKeyEvent[] = [];
        bus.on("place:key_up", (event) => released.push(event));

        useKeyboardStore.getState().addEventListeners();
        press("KeyQ");
        window.dispatchEvent(new Event("blur"));

        expect(released).toEqual([
            { shiftKey: false, key: KeyEventType.PUT_PIXEL },
        ]);

        // And it is genuinely released, not merely announced as one.
        press("KeyQ");
        expect(fired).toHaveLength(2);

        useKeyboardStore.getState().removeEventListeners();
    });
});
