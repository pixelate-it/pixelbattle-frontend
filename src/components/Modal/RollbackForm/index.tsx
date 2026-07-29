import { useState } from "preact/hooks";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import { AppFetch } from "@classes";
import { Button, Checkbox, TextField } from "@components";
import { dateLocale } from "@utils";
import styles from "./index.module.css";

/* Windows the server will accept - ROLLBACK_MAX_HOURS caps this at 24 by
 * default, so nothing here can be rejected out of hand. */
const PRESETS = [
    { label: "1 час", hours: 1 },
    { label: "3 часа", hours: 3 },
    { label: "6 часов", hours: 6 },
    { label: "12 часов", hours: 12 },
    { label: "24 часа", hours: 24 },
];

interface RollbackFormProps {
    userId: string;
    /** Whether the player is already banned, so the ban option is pointless. */
    banned?: boolean;
}

/**
 * Reverts a player's recent pixels, optionally banning them at the same time.
 *
 * Deliberately two-step: the first press only asks the server what the window
 * covers, and the confirm button does not appear until that count is on screen.
 * A rollback rewrites part of a live canvas and cannot be undone - the count is
 * the one piece of information that separates a targeted revert from erasing a
 * whole afternoon of somebody else's art.
 */
export function RollbackForm({ userId, banned = false }: RollbackFormProps) {
    const [hours, setHours] = useState(3);
    const [ban, setBan] = useState(false);
    const [reason, setReason] = useState("");
    const [preview, setPreview] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const { close } = useModalStore();
    const { t, locale } = useTranslation();

    const check = async () => {
        setBusy(true);

        try {
            const result = await AppFetch.rollbackUser({
                id: userId,
                hours,
                dryRun: true,
            });

            setPreview(result.pixels);
        } finally {
            setBusy(false);
        }
    };

    const apply = async () => {
        setBusy(true);

        try {
            await AppFetch.rollbackUser({
                id: userId,
                hours,
                ban: ban && !banned,
                reason: reason || null,
            });

            close();
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={styles.wrapper}>
            <div className={styles.block}>
                <div>{t("Период")}</div>
                <div className={styles.presets}>
                    {PRESETS.map((preset) => (
                        <button
                            key={preset.hours}
                            className={styles.preset}
                            onClick={() => {
                                setHours(preset.hours);
                                // The old count describes a different window.
                                setPreview(null);
                            }}
                            style={{
                                borderColor:
                                    hours === preset.hours
                                        ? "var(--danger)"
                                        : "var(--border)",
                                background:
                                    hours === preset.hours
                                        ? "var(--danger)"
                                        : "transparent",
                            }}
                        >
                            {t(preset.label)}
                        </button>
                    ))}
                </div>
            </div>

            {!banned && (
                <div className={styles.block}>
                    <Checkbox
                        name="rollback-ban"
                        syncValue={ban}
                        onChange={setBan}
                    >
                        {t("Заблокировать навсегда")}
                    </Checkbox>
                    {ban && (
                        <TextField
                            placeholder={t("Причина")}
                            value={reason}
                            onInput={setReason}
                        />
                    )}
                </div>
            )}

            {preview !== null && (
                <div className={styles.preview}>
                    {preview === 0
                        ? t("В этом периоде нет пикселей этого игрока")
                        : t("Будет откачено {{count}} пикс.", {
                              count: preview.toLocaleString(dateLocale(locale)),
                          })}
                </div>
            )}

            {preview === null || preview === 0 ? (
                <Button onClick={check} type="primary" disabled={busy}>
                    {t("Проверить")}
                </Button>
            ) : (
                <Button onClick={apply} type="danger" disabled={busy}>
                    {t("Откатить")}
                </Button>
            )}
        </div>
    );
}
