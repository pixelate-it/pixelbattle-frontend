import "./socket.events";
import "./ui.events";

import { bus } from "@utils/events";
import { appWebSocket } from "@classes";
import {
    useFeaturesStore,
    useInfoStore,
    usePlaceStore,
    useProfileStore,
} from "@stores";
import { delay } from "es-toolkit";
import { ServerNotificationMap } from "@utils/notificationMap";

let cleanup: (() => void) | null = null;
/**
 * The run that is still fetching, so a second caller joins it.
 *
 * `cleanup` alone guards nothing until the first call has already connected:
 * it is assigned after the awaits below, and a remount inside that window (an
 * HMR pass touching `App`'s tree) finds it still null, runs its own fetches,
 * and calls `connect()` a second time with no `close()` in between - leaving a
 * live socket nothing holds a reference to.
 */
let starting: Promise<() => void> | null = null;

export async function bootstrap() {
    if (cleanup) return cleanup;
    if (starting) return starting;

    starting = doBootstrap().finally(() => {
        starting = null;
    });

    return starting;
}

/** Backoff for the game info the socket cannot start without. */
const INFO_RETRY_MS = 1_000;
const INFO_RETRY_MAX_MS = 30_000;

/**
 * `GET /game`, until it answers.
 *
 * The other two fetches swallow their own failures; this one rejected, and the
 * rejection took the whole bootstrap with it - so a page loaded during a
 * deploy, or into a 429, never called `connect()` and sat on a static canvas
 * until the player reloaded. The socket's state handlers merge into this, so
 * it has to land first; it is retried rather than skipped.
 */
async function fetchInfoUntilAnswered() {
    for (
        let wait = INFO_RETRY_MS;
        ;
        wait = Math.min(wait * 2, INFO_RETRY_MAX_MS)
    ) {
        try {
            return await useInfoStore.getState().fetchInfo();
        } catch (error) {
            console.error("Failed to fetch game info, retrying:", error);
            await delay(wait);
        }
    }
}

/**
 * Says why a login failed, if the page was reached by one that did.
 *
 * The OAuth callback answers a refusal with a redirect back here carrying
 * the error's code (`?login_error=NotVerifiedEmail`) - the browser came to it
 * by the provider's redirect, not by a `fetch`, so a JSON error body was the
 * page itself and the player was left on it. Removed from the address once
 * read, so a reload or a shared link does not say it again.
 */
function readLoginError() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("login_error");
    if (code === null) return;

    params.delete("login_error");
    const query = params.toString();
    history.replaceState(
        history.state,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
    );

    /* Own keys only: the code comes off the address bar, and `constructor`
     * would otherwise find Object.prototype's. */
    const copy = Object.hasOwn(ServerNotificationMap, code)
        ? ServerNotificationMap[code]
        : ServerNotificationMap.AuthLogin;

    bus.emit("ui:notify", { ...copy, type: "error" });
}

async function doBootstrap() {
    readLoginError();

    /* Not awaited: nothing below needs it, and a hung request would hold the
     * socket back for its whole timeout. `/login` waits on it itself. */
    void useFeaturesStore.getState().fetch();

    await Promise.all([
        fetchInfoUntilAnswered(),
        usePlaceStore.getState().fetchImage(),
        useProfileStore.getState().fetch(),
    ]);

    appWebSocket.connect();

    cleanup = () => {
        appWebSocket.close();
        bus.all.clear();
        cleanup = null;
    };

    return cleanup;
}
