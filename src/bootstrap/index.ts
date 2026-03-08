import "./socket.events";
import "./ui.events";

import { bus } from "@utils/events";
import { AppWebSocket } from "@classes";
import { usePlaceStore, useProfileStore } from "@stores";

let cleanup: (() => void) | null = null;

export async function bootstrap() {
    if (cleanup) return cleanup;

    await Promise.all([
        usePlaceStore.getState().fetchImage(),
        useProfileStore.getState().fetch()
    ]);

    AppWebSocket.connect();

    cleanup = () => {
        AppWebSocket.close();

        bus.all.clear();
        cleanup = null;
    };

    return cleanup;
}
