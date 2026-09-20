import { h } from "preact";
import { useNotificationsStore, useModalStore, useInfoStore } from "@stores";
import { bus } from "@utils/events";
import { AppFetch } from "@classes";
import { ModeView, ProfileView } from "@components";
import {
    MODAL_ENTRY,
    isModalEntry,
    canvasCorner,
    fromRender,
    ClientNotificationMap,
} from "@utils";

bus.on("ui:notify", ({ message, title, type, duration, vars, action }) => {
    // `undefined` falls through to addNotification's own default lifetime.
    useNotificationsStore
        .getState()
        .addNotification({ message, title, type, vars, action }, duration);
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

/* Which pick is the current one.
 *
 * Every tap starts its own independent lookup, and the panel that opens is
 * whichever one answers last - not whichever one was asked last. Two quick
 * taps with the responses arriving out of order opened the *first* pixel's
 * profile over the second's, and `navigate` replaces rather than pushes once a
 * modal entry is on top, so nothing was left to go back to either. */
let pickSeq = 0;

bus.on("ui:profile_pick", async (point) => {
    const seq = ++pickSeq;

    try {
        /* `point` is where the click landed in the *rendered image*, not the
         * pixel's own coordinate `getPixel` needs - the two only coincide
         * while the canvas' corner sits at (0, 0). Off that corner (any
         * season expanded left or up) an unconverted point queried a pixel
         * offset from the one actually clicked, same class of bug fixed for
         * the eyedropper in pickColorAt.ts. Compare
         * useCoordinatesStore.fetchInfo, which converts for the exact same
         * call. */
        const pixel = await AppFetch.getPixel(
            fromRender(
                point,
                canvasCorner(useInfoStore.getState().info?.canvas),
            ),
        );

        // Overtaken by a later tap while this one was in flight.
        if (seq !== pickSeq) return;

        /* A game mode painted this one, which the server says outright - not
         * inferred from a missing author, since that covers a deleted
         * account and a moderator fill too. There is no profile behind a
         * mode and never will be, and an empty one told the player nothing
         * about the purple creeping across their drawing; the mode's own
         * description is what they were after. */
        if (pixel.system) {
            useModalStore.getState().open(
                /* Static: the card already names the mode, in the mode's own
                   color. Putting the name in the title too made it the only
                   thing on screen said twice. */
                "notifications.about_this_mode",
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
                    "header.profile",
                    h(ProfileView, { profile: Promise.resolve(null) }),
                );
            return;
        }

        navigate(`/users/${pixel.author.id}`);
    } catch {
        // Same again: a stale failure must not raise a toast over a pick that
        // is still on its way, or has already landed.
        if (seq !== pickSeq) return;

        /* mitt does not await (or catch) what a listener returns, so a
         * rejection here - a network failure before any response arrived, an
         * API error AppFetch.processError already raised its own notice for -
         * went unhandled, and the click looked like it had done nothing at
         * all. */
        bus.emit("ui:notify", {
            ...ClientNotificationMap.ProfilePickFailed,
            type: "error",
        });
    }
});
