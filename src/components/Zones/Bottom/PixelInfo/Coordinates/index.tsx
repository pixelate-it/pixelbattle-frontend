import { Point } from "pixi.js";
import { useInfoStore } from "@stores";
import { useTranslation } from "@hooks";
import { canvasOrigin, copyPixelLink } from "@utils";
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

    /* Shares this exact pixel, rather than the camera centre that the share
     * button next door already covers. Shared with the keybind - see
     * `copyPixelLink`. */
    const share = () =>
        copyPixelLink(
            coordinates,
            canvasOrigin(useInfoStore.getState().info?.canvas),
        );

    return (
        <button
            className={styles.coordinates}
            style={{ opacity: 1 }}
            onClick={share}
            title={t("Скопировать ссылку на этот пиксель")}
        >
            {coordinates.x + ", " + coordinates.y}
        </button>
    );
}
