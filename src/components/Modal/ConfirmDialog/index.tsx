import { Button } from "@components";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

interface ConfirmDialogProps {
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm: () => void;
}

export function ConfirmDialog({
    message,
    confirmLabel = "Подтвердить",
    cancelLabel = "Отмена",
    onConfirm
}: ConfirmDialogProps) {
    const { close } = useModalStore();
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper}>
            <p className={styles.message}>{t(message)}</p>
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
