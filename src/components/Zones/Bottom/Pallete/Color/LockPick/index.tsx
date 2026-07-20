import { Icon } from "@components";
import { usePickerStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

export function LockPick() {
    const picker = usePickerStore();
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper} title={t("Закрепить позицию холста")}>
            <input
                type="checkbox"
                name="lock-pick"
                className={styles.input}
                onInput={() => picker.toggle("lock")}
                checked={picker.isEnabled.lock}
            />
            <Icon icon="lock" className={styles.icon} viewBoxSize={16} />
        </div>
    );
}
