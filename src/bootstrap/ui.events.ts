import { h } from "preact";
import { useNotificationsStore, useModalStore } from "@stores";
import { bus } from "@utils/events";
import { AppFetch } from "@classes";
import { ProfileView } from "@components";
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
