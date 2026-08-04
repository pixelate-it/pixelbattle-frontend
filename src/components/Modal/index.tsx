import { isMobile } from "pixi.js";
import { useEffect, useRef } from "preact/hooks";
import { Icon } from "@components";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/**
 * Everything Tab can land on, in document order.
 *
 * `:not([disabled])` because a disabled control is skipped by the browser too,
 * and `tabindex="-1"` is the marker for "focusable by script, not by Tab" - the
 * dialog box itself carries one so it can be focused when it holds nothing
 * focusable at all.
 */
const FOCUSABLE = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
].join(",");

export function Modal() {
    const modal = useModalStore();
    const { t } = useTranslation();
    const box = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!modal.modal) return;

        /* Where focus goes back to when this closes - the button that opened
         * it, in every case that matters. Without it, dismissing a dialog
         * leaves focus on <body> and the next Tab starts over from the top of
         * the page. */
        const opener = document.activeElement as HTMLElement | null;

        const focusable = () =>
            Array.from(
                box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
            ).filter((element) => element.offsetParent !== null);

        // Focus moves in, so the first Tab continues from inside the dialog
        // rather than from wherever the pointer left it on the page behind.
        (focusable()[0] ?? box.current)?.focus();

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                modal.close();
                return;
            }

            /* Tab is confined to the dialog. Left alone it walked straight out
             * the back of it: the header's buttons, the side panels, the
             * palette - every control the dialog is covering was still
             * reachable, and could be activated with Enter against a screen the
             * player could not see. It is also what a dialog is *for*: a modal
             * that the keyboard can leave without dismissing it is not one. */
            if (event.key !== "Tab" || !box.current) return;

            const items = focusable();

            // Nothing to move between - hold focus on the box itself.
            if (items.length === 0) {
                event.preventDefault();
                box.current.focus();
                return;
            }

            const first = items[0]!;
            const last = items[items.length - 1]!;
            const active = document.activeElement;

            if (!box.current.contains(active)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
                return;
            }

            // Wrap around at either end, which is the whole trap: the browser
            // only leaves the dialog by stepping off one of these two.
            if (event.shiftKey && active === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            }
        };

        window.addEventListener("keydown", handleKeyDown);

        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            opener?.focus?.();
        };
    }, [modal.modal, modal.close]);

    if (!modal.modal) return null;

    return (
        <div
            className={styles.background}
            onClick={() => !isMobile.phone && modal.close()}
        >
            <div
                ref={box}
                role="dialog"
                aria-modal="true"
                tabIndex={-1}
                className={styles.modal}
                onClick={(e) => e.stopPropagation()}
            >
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
export * from "./TagView";
