/**
 * The actions a key can be bound to.
 *
 * **Append only.** The numbers are the persisted format: a player's binds are
 * stored under them (see `normalizeAliases`), so renumbering hands somebody
 * else's key to an action they never chose.
 */
export enum KeyEventType {
    PUT_PIXEL = 1,
    COLOR_PICK,
    PROFILE_PICK,
    TOGGLE_OVERLAYS,
    TOGGLE_SNAPSHOT,
    TOGGLE_LOCK,
    DISABLE_SNAPSHOT,
    TOGGLE_HEATMAP,
    COPY_LINK,
    NEXT_OVERLAY,
    TOGGLE_OVERLAY_VISIBLE,
    CENTER_ON_OVERLAY,
    /* Held, not tapped: these two run for as long as their key is down, which
     * is why `place:key_up` has a subscriber at all and why a window that
     * blurs mid-press has to announce a release (see the keyboard store's
     * `releaseAll`). A latch nobody unlatches is a canvas that never stops
     * zooming. */
    ZOOM_IN,
    ZOOM_OUT,
}

export type PlaceKeyEvent = {
    shiftKey: boolean;
    key: KeyEventType;
};

export const keyElementToUiName: Record<KeyEventType, string> = {
    [KeyEventType.PUT_PIXEL]: "hotkeys.place_pixel",
    [KeyEventType.COLOR_PICK]: "hotkeys.pick_pixel_color",
    [KeyEventType.PROFILE_PICK]: "hotkeys.open_pixel_author_profile",
    [KeyEventType.TOGGLE_OVERLAYS]: "hotkeys.next_overlay_mode",
    [KeyEventType.TOGGLE_SNAPSHOT]: "hotkeys.start_finish_canvas_snapshot",
    [KeyEventType.TOGGLE_LOCK]: "hotkeys.lock_canvas_position",
    [KeyEventType.DISABLE_SNAPSHOT]: "hotkeys.disable_canvas_snapshot",
    [KeyEventType.TOGGLE_HEATMAP]: "hotkeys.toggle_the_heatmap",
    [KeyEventType.COPY_LINK]: "hotkeys.copy_a_link_to_the_pixel",
    [KeyEventType.NEXT_OVERLAY]: "hotkeys.next_stencil",
    [KeyEventType.TOGGLE_OVERLAY_VISIBLE]: "hotkeys.show_hide_stencils",
    [KeyEventType.CENTER_ON_OVERLAY]: "hotkeys.camera_to_the_current_stencil",
    [KeyEventType.ZOOM_IN]: "hotkeys.zoom_in",
    [KeyEventType.ZOOM_OUT]: "hotkeys.zoom_out",
};

export const keyElementToUiNameKeys = Object.keys(keyElementToUiName);

/**
 * Input types that are pressed rather than typed into.
 *
 * A palette swatch is an `<input type="radio">` and keeps focus after it is
 * clicked, so treating every `<input>` as a text field would mean picking a
 * color with the mouse silently switched the keybinds off until the player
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
 * Whether an event landed on something the player is typing into, rather
 * than a control that merely happens to be an `<input>` (a radio, a file
 * picker) or the canvas itself.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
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
