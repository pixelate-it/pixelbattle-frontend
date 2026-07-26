import { Icon } from "@components";
import { useNotificationsStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/**
 * Copies a link to whatever the camera is currently framing.
 *
 * Nothing is computed here: PlaceApp mirrors the camera into the address bar
 * on every move, so the current URL already *is* the shareable link
 * (?x=&y=&zoom=).
 */
export function ShareLink() {
    const notify = useNotificationsStore((state) => state.addNotification);
    const { t } = useTranslation();

    const share = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);

            notify({
                type: "success",
                title: "Ссылка скопирована",
                message: "Она откроет холст на этом месте",
            });
        } catch {
            // Clipboard access needs a secure context and can be refused
            // outright; say so rather than silently doing nothing.
            notify({
                type: "error",
                title: "Не удалось скопировать",
                message: "Ваш браузер не поддерживает работу c буфером обмена",
            });
        }
    };

    return (
        <button
            className={styles.button}
            onClick={share}
            title={t("Поделиться этим местом")}
            aria-label={t("Поделиться этим местом")}
        >
            <Icon icon="link" className={styles.icon} />
        </button>
    );
}
