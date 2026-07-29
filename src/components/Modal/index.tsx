import { isMobile } from "pixi.js";
import { useEffect } from "preact/hooks";
import { Icon } from "@components";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

export function Modal() {
    const modal = useModalStore();
    const { t } = useTranslation();

    useEffect(() => {
        if (!modal.modal) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                modal.close();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [modal.modal, modal.close]);

    if (!modal.modal) return null;

    return (
        <div
            className={styles.background}
            onClick={() => !isMobile.phone && modal.close()}
        >
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.top}>
                    <h3 className={styles.title}>{t(modal!.modal!.title)}</h3>
                    <button
                        className={styles.close}
                        onClick={() => modal.close()}
                    >
                        <Icon icon="plus" size={25} />
                    </button>
                </div>
                <div className={styles.body}>{modal.modal?.children}</div>
            </div>
        </div>
    );
}

export * from "./BanForm";
export * from "./ConfirmDialog";
export * from "./ProfileView";
export * from "./RollbackForm";
export * from "./TagView";
