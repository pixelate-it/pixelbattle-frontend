import "./socket.events";
import "./ui.events";

import { bus } from "@utils/events";
import { appWebSocket } from "@classes";
import { useInfoStore, usePlaceStore, useProfileStore } from "@stores";

let cleanup: (() => void) | null = null;

export async function bootstrap() {
    if (cleanup) return cleanup;

    await Promise.all([
        useInfoStore.getState().fetchInfo(),
        usePlaceStore.getState().fetchImage(),
        useProfileStore.getState().fetch()
    ]);

    appWebSocket.connect();

    cleanup = () => {
        appWebSocket.close();
        bus.all.clear();
        cleanup = null;
    };

    return cleanup;
}
