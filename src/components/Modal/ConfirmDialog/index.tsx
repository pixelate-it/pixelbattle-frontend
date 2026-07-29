import { Button } from "@components";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

interface ConfirmDialogProps {
    message: string;
    /** Interpolated into `message`, so the name being acted on can appear. */
    values?: Record<string, string>;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm: () => void;
}

export function ConfirmDialog({
    message,
    values,
    confirmLabel = "Подтвердить",
    cancelLabel = "Отмена",
    onConfirm,
}: ConfirmDialogProps) {
    const { close } = useModalStore();
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper}>
            <p className={styles.message}>{t(message, values)}</p>
            <div className={styles.buttons}>
                <Button onClick={() => close()}>{t(cancelLabel)}</Button>
                <Button
                    type="danger"
                    onClick={() => {
                        close();
                        onConfirm();
                    }}
                >
                    {t(confirmLabel)}
                </Button>
            </div>
        </div>
    );
}
