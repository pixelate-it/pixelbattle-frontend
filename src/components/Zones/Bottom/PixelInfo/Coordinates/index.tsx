import { Point } from "pixi.js";
import { useInfoStore, useNotificationsStore } from "@stores";
import { useTranslation } from "@hooks";
import {
    canvasOrigin,
    readViewParams,
    toCanonical,
    viewParamsUrl,
} from "@utils";
import styles from "./index.module.css";

export function Coordinates({
    coordinates,
    empty,
}: {
    coordinates: Point;
    empty: boolean;
}) {
    const notify = useNotificationsStore((state) => state.addNotification);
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
     * button next door already covers. Zoom is lifted from the current URL,
     * which PlaceApp keeps in step with the viewport. */
    const share = async () => {
        const zoom = readViewParams(window.location.search)?.zoom;

        /* `coordinates` is where the pixel is on the canvas right now; the
         * link has to name where it is in the artwork, or the next expansion
         * quietly re-points it at whatever moved into that slot. */
        const canonical = toCanonical(
            coordinates,
            canvasOrigin(useInfoStore.getState().info?.canvas),
        );

        try {
            await navigator.clipboard.writeText(
                viewParamsUrl({ ...canonical, zoom }, window.location),
            );

            notify({
                type: "success",
                title: "Ссылка скопирована",
                message: "Она откроет холст на этом пикселе",
            });
        } catch {
            notify({
                type: "error",
                title: "Не удалось скопировать",
                message: "Ваш браузер не поддерживает работу c буфером обмена",
            });
        }
    };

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
