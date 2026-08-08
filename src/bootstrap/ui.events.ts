import { h } from "preact";
import { useNotificationsStore, useModalStore } from "@stores";
import { bus } from "@utils/events";
import { AppFetch } from "@classes";
import { ModeView, ProfileView } from "@components";
import { MODAL_ENTRY } from "@utils";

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
function navigate(url: string) {
    history.pushState(MODAL_ENTRY, "", url);
    dispatchEvent(new PopStateEvent("popstate"));
}

bus.on("ui:profile_pick", async (point) => {
    const pixel = await AppFetch.getPixel(point);

    /* A game mode painted this one. There is no profile behind it and never
     * will be, and sending somebody to an empty one tells them nothing about
     * the purple creeping across their drawing - the mode's own description is
     * the answer they were after. */
    if (pixel.system) {
        useModalStore.getState().open(
            pixel.system.name,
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
