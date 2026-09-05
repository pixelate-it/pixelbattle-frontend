import { Point } from "pixi.js";
import { useInfoStore } from "@stores";
import { useTranslation } from "@hooks";
import { canvasCorner, fromRender } from "@utils";
import styles from "./index.module.css";

export function Coordinates({
    coordinates,
    empty,
}: {
    coordinates: Point;
    empty: boolean;
}) {
    const { t } = useTranslation();

    if (empty) {
        // Fixes jumping when sidebar in scroll mode
        return (
            <p className={[styles.coordinates, styles.empty].join(" ")}>
                {t("zones.empty")}
            </p>
        );
    }

    /* What the store holds is where the pointer is in the image; what a player
     * reads - and what a link carries - is the pixel's own coordinate, which
     * on a season expanded left or up is a different pair and can be negative.
     * That is the whole reason the coordinate is signed: it is the number a
     * player can say out loud and another player can find. */
    const point = fromRender(
        coordinates,
        canvasCorner(useInfoStore.getState().info?.canvas),
    );

    /* Plain readout, not a click target - a coordinate sitting where a
     * player's cursor already tends to be made "just glance at the numbers"
     * accidentally copy a link. Sharing this exact pixel is still reachable
     * through the COPY_LINK keybind, which calls the same `copyPixelLink`. */
    return (
        <p className={styles.coordinates} style={{ opacity: 1 }}>
            {point.x + ", " + point.y}
        </p>
    );
}
