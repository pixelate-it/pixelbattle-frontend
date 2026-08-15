import { Point } from "pixi.js";
import { useInfoStore } from "@stores";
import { useTranslation } from "@hooks";
import { canvasCorner, copyPixelLink, fromRender } from "@utils";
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
                {t("Пусто")}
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

    /* Shares this exact pixel, rather than the camera centre that the share
     * button next door already covers. Shared with the keybind - see
     * `copyPixelLink`. */
    const share = () =>
        copyPixelLink(
            coordinates,
            canvasCorner(useInfoStore.getState().info?.canvas),
        );

    return (
        <button
            className={styles.coordinates}
            style={{ opacity: 1 }}
            onClick={share}
            title={t("Скопировать ссылку на этот пиксель")}
        >
            {point.x + ", " + point.y}
        </button>
    );
}
