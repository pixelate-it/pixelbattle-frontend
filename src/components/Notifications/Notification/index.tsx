import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "@components";
import { useNotificationsStore, type NotificationInfo } from "@stores";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/** Must match the exit animation's duration in index.module.css. */
const EXIT_ANIMATION_MS = 200;

/**
 * The least a resumed countdown is left with, so a card whose time ran down
 * while it was being read does not vanish the instant the pointer leaves it.
 */
const MIN_RESUME_MS = 1000;

/**
 * Resolves the `{{placeholders}}` that are themselves translation keys.
 *
 * Here rather than where the notification was raised, so a value follows the
 * catalog the same way the sentence around it does - see `NotificationVar`.
 */
function resolveVars(
    vars: NotificationInfo["vars"],
    t: (key: string, vars?: Record<string, string | number>) => string,
): Record<string, string | number> | undefined {
    if (!vars) return undefined;

    return Object.fromEntries(
        Object.entries(vars).map(([name, value]) => [
            name,
            typeof value === "object" ? t(value.key, value.vars) : value,
        ]),
    );
}

export const Notification = ({
    notification,
}: {
    notification: NotificationInfo;
}) => {
    const [leaving, setLeaving] = useState(false);
    const [paused, setPaused] = useState(false);
    const { t } = useTranslation();

    const remove = useNotificationsStore((state) => state.removeNotification);

    const dismiss = useCallback(() => {
        // Play the exit animation, then drop it from the store. Guarded so a
        // click during the animation can't queue a second removal.
        setLeaving((already) => {
            if (already) return already;

            setTimeout(() => remove(notification.id), EXIT_ANIMATION_MS);
            return true;
        });
    }, [notification.id, remove]);

    // Holds the latest dismiss without restarting the countdown every render.
    const dismissRef = useRef(dismiss);
    dismissRef.current = dismiss;

    /* What is left of the countdown. A pause stops the clock rather than
     * resetting it: restarting from the full duration on every resume meant
     * brushing over a card again and again kept it up indefinitely. */
    const remainingRef = useRef(notification.duration);

    useEffect(() => {
        remainingRef.current = notification.duration;
    }, [notification.duration]);

    useEffect(() => {
        // duration <= 0 means "stays until dismissed". Pausing while the user
        // is reading (hover on desktop, press-and-hold on touch) stops a long
        // message vanishing mid-sentence.
        if (notification.duration <= 0 || paused) return;

        const startedAt = Date.now();
        const timer = setTimeout(
            () => dismissRef.current(),
            remainingRef.current,
        );

        return () => {
            clearTimeout(timer);
            remainingRef.current = Math.max(
                remainingRef.current - (Date.now() - startedAt),
                Math.min(MIN_RESUME_MS, notification.duration),
            );
        };
    }, [notification.duration, paused]);

    return (
        <div
            className={[
                styles.notification,
                styles[notification.type],
                leaving ? styles.leaving : "",
            ].join(" ")}
            role="status"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onPointerDown={() => setPaused(true)}
            onPointerUp={() => setPaused(false)}
            onPointerCancel={() => setPaused(false)}
        >
            <div className={styles.text}>
                <p className={styles.title}>{t(notification.title)}</p>
                {/* Always rendered. This used to be revealed on :hover, which
                    left the actual explanation unreachable on touch. */}
                <p className={styles.message}>
                    {t(notification.message, resolveVars(notification.vars, t))}
                </p>
                {notification.action && (
                    <div className={styles.actions}>
                        <button
                            type="button"
                            className={styles.actionButton}
                            onClick={notification.action.onClick}
                        >
                            {t(notification.action.label)}
                        </button>
                    </div>
                )}
            </div>

            <button
                className={styles.close}
                onClick={dismiss}
                title={t("notifications.close")}
                aria-label={t("notifications.close")}
            >
                <Icon icon="plus" size={14} />
            </button>
        </div>
    );
};
