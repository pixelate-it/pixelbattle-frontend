import { Point } from "pixi.js";
import { appWebSocket } from "@classes";
import {
    usePaletteStore,
    useProfileStore,
    useInfoStore,
    usePlaceStore,
    useCooldownStore
} from "@stores";
import type { PlaceView } from "./PlaceView";

export type Reason =
    "Cooldown" | "Not logged" | "Game ended" | "Banned" | "NoConnection";

export function placePixel(view: PlaceView, point: Point): Reason | undefined {
    const cooldownStore = useCooldownStore.getState();
    const profileStore = useProfileStore.getState();
    const infoStore = useInfoStore.getState();
    const placeStore = usePlaceStore.getState();
    const paletteStore = usePaletteStore.getState();

    const image = placeStore.image;
    const info = infoStore.info;

    if (cooldownStore.hasCooldown()) {
        return "Cooldown";
    }

    if (!profileStore.isAuthenticated()) {
        return "Not logged";
    }

    if (!info || !image) return;

    if (info.ended) {
        return "Game ended";
    }

    if (profileStore.isBanned()) {
        return "Banned";
    }

    if (appWebSocket.closed) {
        return "NoConnection";
    }

    const color = image.getPixel(point);

    view.setSquare(point, paletteStore.selected);

    appWebSocket
        .putPixel(point.x + point.y * image.size.x, paletteStore.selected)
        .catch(() => {
            view.setSquare(point, color);
        });
}
