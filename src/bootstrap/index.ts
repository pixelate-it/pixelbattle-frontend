import "./socket.events";
import "./ui.events";

import { bus } from "@utils/events";
import { AppWebSocket } from "@classes";
import { useInfoStore, usePlaceStore, useProfileStore } from "@stores";
import { OverlaysMigration } from "@migrations";

let cleanup: (() => void) | null = null;

export async function bootstrap() {
    if (cleanup) return cleanup;

    await Promise.all([
        useInfoStore.getState().fetchInfo(),
        usePlaceStore.getState().fetchImage(),
        useProfileStore.getState().fetch()
    ]);

    if (OverlaysMigration.check()) await OverlaysMigration.migrate();

    AppWebSocket.connect();

    cleanup = () => {
        AppWebSocket.close();
        bus.all.clear();
        cleanup = null;
    };

    return cleanup;
}
