import { Point } from "pixi.js";
import { appWebSocket } from "@classes";
import {
    activeColor,
    useProfileStore,
    useInfoStore,
    usePlaceStore,
    useCooldownStore,
} from "@stores";
import type { PlaceView } from "./PlaceView";

export type Reason =
    "Cooldown" | "Not logged" | "Game ended" | "Banned" | "NoConnection";

export function placePixel(view: PlaceView, point: Point): Reason | undefined {
    const cooldownStore = useCooldownStore.getState();
    const profileStore = useProfileStore.getState();
    const infoStore = useInfoStore.getState();
    const placeStore = usePlaceStore.getState();

    const image = placeStore.image;
    const info = infoStore.info;

    if (cooldownStore.hasCooldown()) {
        return "Cooldown";
    }

    if (!profileStore.isAuthenticated()) {
        return "Not logged";
    }

    if (!info || !image) return;

    /* Nothing downstream survives a coordinate that is not a real number: the
     * canvas write poisons its dirty rectangle and stops repainting, and the
     * id sent to the server - x + y * width - is not a pixel anyone pointed
     * at. It reaches here from a pointer position that has gone NaN, which is
     * rare and not the player's doing either way. */
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;

    if (
        point.x < 0 ||
        point.y < 0 ||
        point.x >= image.size.x ||
        point.y >= image.size.y
    )
        return;

    if (!infoStore.isRunning()) {
        return "Game ended";
    }

    if (profileStore.isBanned()) {
        return "Banned";
    }

    if (appWebSocket.closed) {
        return "NoConnection";
    }

    const color = image.getPixel(point);

    /* Not `paletteStore.selected`: while a season restricts its palette the
       choice lives in the mode layer, and placing the player's own colour
       here would send one the server is about to refuse. */
    const placing = activeColor();

    view.setSquare(point, placing);

    appWebSocket
        .putPixel(point.x + point.y * image.size.x, placing)
        .catch((err) => {
            view.revertSquare(point, color);

            // A plain Error means the send never got a real answer from the
            // server at all (ack timeout / connection dropped) - there's no
            // authoritative cooldown to respect, so don't leave a cooldown
            // running for a placement that never happened. A server-issued
            // rejection (e.g. a genuine cooldown error) is a decoded proto
            // Error object, not a JS Error, and already gets its real
            // `until` applied via AppWebSocket's onMessage handler - don't
            // clobber that here.
            if (err instanceof Error) {
                useCooldownStore.getState().cancel();
            }
        });
}
