import { Point } from "pixi.js";
import type { AppColor } from "@classes";
import { OverlayViewMode, useOverlayStore, usePlaceStore } from "@stores";

export function pickColorAt(placePoint: Point): AppColor {
    const overlays = useOverlayStore.getState();
    const image = usePlaceStore.getState().image!;

    const getColorFromOverlay = (current: number) => {
        const overlay = overlays.overlays[current];
        const pos = overlay.position;
        const img = overlay.image;
        const isOnTop =
            placePoint.x >= pos.x &&
            placePoint.y >= pos.y &&
            placePoint.x < pos.x + img.size.x &&
            placePoint.y < pos.y + img.size.y;

        if (!isOnTop) return undefined;

        const overlayPoint = new Point(
            placePoint.x - pos.x,
            placePoint.y - pos.y
        );
        const color = overlay.getPixel(
            overlayPoint,
            image.getPixel(placePoint)
        );
        if (img.getPixel(overlayPoint).alpha > 0) return color;
        return undefined;
    };

    if (overlays.current !== -1)
        if (overlays.viewMode === OverlayViewMode.All)
            for (let i = overlays.overlays.length - 1; i >= 0; i--) {
                const v = getColorFromOverlay(i);
                if (undefined === v) continue;
                else return v;
            }
        else if (OverlayViewMode.Single === overlays.viewMode) {
            const v = getColorFromOverlay(overlays.current);
            if (v) return v;
        }

    return image.getPixel(placePoint);
}
