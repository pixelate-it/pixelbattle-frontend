import { Icon } from "@components";
import { usePickerStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

export function ColorPick() {
    const picker = usePickerStore();
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper} title={t("palette.eyedropper")}>
            <input
                type="checkbox"
                name="color-pick"
                className={styles.input}
                onInput={() => picker.toggle("color")}
                checked={picker.isEnabled.color}
            />
            <Icon
                icon="color-picker"
                className={styles.icon}
                viewBoxSize={21}
            />
        </div>
    );
}
