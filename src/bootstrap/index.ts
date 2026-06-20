import "./socket.events";
import "./ui.events";

import { bus } from "@utils/events";
import { AppWebSocket } from "@classes";
import { useInfoStore, usePlaceStore, useProfileStore } from "@stores";

let cleanup: (() => void) | null = null;

export async function bootstrap() {
    if (cleanup) return cleanup;

    await Promise.all([
        useInfoStore.getState().fetchInfo(),
        usePlaceStore.getState().fetchImage(),
        useProfileStore.getState().fetch()
    ]);

    AppWebSocket.connect();
    const info = setInterval(() => useInfoStore.getState().fetchInfo(), 30000);

    cleanup = () => {
        AppWebSocket.close();
        clearInterval(info);
        bus.all.clear();
        cleanup = null;
    };

    return cleanup;
}
