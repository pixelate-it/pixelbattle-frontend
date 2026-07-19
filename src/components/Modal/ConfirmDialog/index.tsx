import { Button } from "@components";
import { useModalStore } from "@stores";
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

    return (
        <div className={styles.wrapper}>
            <p className={styles.message}>{message}</p>
            <div className={styles.buttons}>
                <Button onClick={() => close()}>{cancelLabel}</Button>
                <Button
                    type="danger"
                    onClick={() => {
                        close();
                        onConfirm();
                    }}
                >
                    {confirmLabel}
                </Button>
            </div>
        </div>
    );
}
