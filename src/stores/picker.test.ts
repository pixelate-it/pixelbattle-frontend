import { describe, it, expect, beforeEach } from "vitest";
// Through the barrel - see the note at the top of keyboard.test.ts.
import { usePickerStore } from "@stores";

const enabled = () => usePickerStore.getState().isEnabled;

describe("usePickerStore", () => {
    beforeEach(() => {
        usePickerStore.setState({
            isEnabled: {
                color: false,
                profile: false,
                lock: false,
                bypassCooldown: false,
            },
        });
    });

    /* The two decide what the *next* click on the canvas does, and a click only
     * does one thing. With both lit the canvas checked `profile` first: the
     * eyedropper turned on, took no color, and went out again along with it -
     * two buttons deactivated and one of them never ran. */
    it("turns the profile picker off when the eyedropper goes on", () => {
        usePickerStore.getState().toggle("profile");
        usePickerStore.getState().toggle("color");

        expect(enabled().color).toBe(true);
        expect(enabled().profile).toBe(false);
    });

    it("turns the eyedropper off when the profile picker goes on", () => {
        usePickerStore.getState().toggle("color");
        usePickerStore.getState().toggle("profile");

        expect(enabled().color).toBe(false);
        expect(enabled().profile).toBe(true);
    });

    it("still switches each one off again on a second press", () => {
        usePickerStore.getState().toggle("color");
        usePickerStore.getState().toggle("color");

        expect(enabled().color).toBe(false);
        expect(enabled().profile).toBe(false);
    });

    /* The camera lock is about the view, not about the click, so it composes
     * with either of them rather than competing. */
    it("leaves the canvas lock alone, and is left alone by it", () => {
        usePickerStore.getState().toggle("color");
        usePickerStore.getState().toggle("lock");

        expect(enabled()).toEqual({
            color: true,
            profile: false,
            lock: true,
            bypassCooldown: false,
        });

        usePickerStore.getState().toggle("profile");

        expect(enabled().lock).toBe(true);
    });

    it("disablePickModes clears both without touching the lock", () => {
        usePickerStore.getState().toggle("lock");
        usePickerStore.getState().toggle("profile");
        usePickerStore.getState().disablePickModes();

        expect(enabled()).toEqual({
            color: false,
            profile: false,
            lock: true,
            bypassCooldown: false,
        });
    });

    /* Same as the camera lock: about a moderator's own placement gating, not
     * about what the next click does, so it composes with either pick mode
     * rather than competing. */
    it("leaves bypassCooldown alone when a pick mode toggles, and vice versa", () => {
        usePickerStore.getState().toggle("bypassCooldown");
        usePickerStore.getState().toggle("color");

        expect(enabled()).toEqual({
            color: true,
            profile: false,
            lock: false,
            bypassCooldown: true,
        });

        usePickerStore.getState().toggle("bypassCooldown");

        expect(enabled().color).toBe(true);
        expect(enabled().bypassCooldown).toBe(false);
    });
});
