import { h } from "preact";
import { useNotificationsStore, useModalStore } from "@stores";
import { bus } from "@utils/events";
import { AppFetch } from "@classes";
import { ModeView, ProfileView } from "@components";
import { MODAL_ENTRY, isModalEntry } from "@utils";

bus.on("ui:notify", ({ message, title, type, duration }) => {
    // `undefined` falls through to addNotification's own default lifetime.
    useNotificationsStore
        .getState()
        .addNotification({ message, title, type }, duration);
});

// preact-iso has no imperative navigate export usable outside a component -
// its LocationProvider drives routing off "popstate", so pushing history
// state and re-dispatching that event is the standard way to navigate from
// non-component code like this event bus handler.
//
// Replaces rather than pushes when the entry on top is already one of ours:
// picking a second profile without closing the first used to push a second
// MODAL_ENTRY on top of it, so closing the one just opened called
// `history.back()` straight onto the one still sitting underneath and
// reopened it. Only the first hop, off the canvas, should be a real push -
// every one after that is replacing what modal is showing, not stacking on
// top of it.
function navigate(url: string) {
    if (isModalEntry()) history.replaceState(MODAL_ENTRY, "", url);
    else history.pushState(MODAL_ENTRY, "", url);
    dispatchEvent(new PopStateEvent("popstate"));
}

bus.on("ui:profile_pick", async (point) => {
    const pixel = await AppFetch.getPixel(point);

    /* A game mode painted this one, which the server says outright - not
     * inferred from a missing author, since that covers a deleted account and
     * a moderator fill too. There is no profile behind a mode and never will
     * be, and an empty one told the player nothing about the purple creeping
     * across their drawing; the mode's own description is what they were
     * after. */
    if (pixel.system) {
        useModalStore.getState().open(
            /* Static: the card already names the mode, in the mode's own
               colour. Putting the name in the title too made it the only thing
               on screen said twice. */
            "Описание режима",
            h(ModeView, {
                id: pixel.system.id,
                name: pixel.system.name,
                accent: pixel.system.accent,
            }),
        );
        return;
    }

    if (!pixel.author) {
        useModalStore
            .getState()
            .open(
                "Профиль",
                h(ProfileView, { profile: Promise.resolve(null) }),
            );
        return;
    }

    navigate(`/users/${pixel.author.id}`);
});
