import { Icon } from "@components";
import { useHeatmapStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/** Toggles the contested-pixel overlay over the canvas. */
export function HeatPick() {
    const heatmap = useHeatmapStore();
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper} title={t("Тепловая карта")}>
            <input
                type="checkbox"
                name="heat-pick"
                className={styles.input}
                onInput={() => heatmap.toggle()}
                checked={heatmap.visible}
            />
            <Icon icon="heat" className={styles.icon} viewBoxSize={16} />
        </div>
    );
}
