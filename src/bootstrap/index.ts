import "./socket.events";
import "./ui.events";

import { bus } from "@utils/events";
import { appWebSocket } from "@classes";
import { useInfoStore, usePlaceStore, useProfileStore } from "@stores";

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

async function doBootstrap() {
    await Promise.all([
        useInfoStore.getState().fetchInfo(),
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
