import {
    cloneElement,
    h,
    isValidElement,
    type ComponentChildren,
    type VNode,
} from "preact";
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
    /**
     * Run instead of simply closing when the player backs out.
     *
     * There is one modal slot, so a confirmation raised from inside another
     * modal replaces it - and cancelling would otherwise dismiss both, taking
     * the screen the player was on away as the price of saying no. See
     * `openConfirm`, which is what usually supplies this.
     */
    onCancel?: () => void;
}

export function ConfirmDialog({
    message,
    values,
    confirmLabel = "modal.confirm",
    cancelLabel = "common.cancel",
    onConfirm,
    onCancel,
}: ConfirmDialogProps) {
    const { close } = useModalStore();
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper}>
            <p className={styles.message}>{t(message, values)}</p>
            <div className={styles.buttons}>
                <Button onClick={() => (onCancel ? onCancel() : close())}>
                    {t(cancelLabel)}
                </Button>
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

/**
 * Raises a confirmation over whatever modal is already open, and puts that
 * modal back if the player backs out.
 *
 * The alternative - opening the dialog directly - loses the screen underneath
 * on cancel, which is the wrong price for declining a destructive action: it
 * makes "no" cost more than "yes", and for something reached from inside a
 * profile or a tag it means finding the way back in again.
 *
 * Restoring re-mounts rather than resumes: the stored value is the vnode, so
 * the view comes back as it was first opened, not as it was left. That is fine
 * for the views this is used from, which read their state from the stores.
 */
export function openConfirm(
    title: string,
    props: ConfirmDialogProps & { onCancel?: never },
) {
    const { modal, open, close } = useModalStore.getState();

    const restore = () => {
        if (!modal) return close();

        /* Cloned, not put back as-is. Preact writes its own bookkeeping into a
         * vnode as it renders it - the DOM node it produced, its children -
         * so re-rendering one that has already been mounted and torn down is
         * handing the diff a description of a tree that is not there any more.
         * A fresh element off the same type and props is the same screen
         * without that. */
        useModalStore.setState({
            modal: {
                ...modal,
                children: isValidElement(modal.children)
                    ? cloneElement(modal.children as VNode)
                    : modal.children,
            },
        });
    };

    open(
        title,
        h(ConfirmDialog, {
            ...props,
            onCancel: restore,
        }) as ComponentChildren,
    );
}
