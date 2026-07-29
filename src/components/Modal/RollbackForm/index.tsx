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

/* No "forever" here, unlike BanForm. A permanent ban is a decision worth
 * making on its own screen - offered as a checkbox on a destructive action it
 * gets ticked along with everything else. The server rejects an open-ended ban
 * from this route for the same reason. */
const BAN_PRESETS = [
    { label: "1 день", days: 1 },
    { label: "3 дня", days: 3 },
    { label: "7 дней", days: 7 },
    { label: "14 дней", days: 14 },
    { label: "30 дней", days: 30 },
];

const DAY_MS = 86_400_000;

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
    const [banDays, setBanDays] = useState(7);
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
                apply: false,
            });

            setPreview(result.pixels);
        } finally {
            setBusy(false);
        }
    };

    const apply = async () => {
        setBusy(true);

        const banning = ban && !banned;

        try {
            await AppFetch.rollbackUser({
                id: userId,
                hours,
                apply: true,
                ban: banning,
                reason: reason || null,
                /* Only when actually banning: the route rejects an open-ended
                 * ban, and sending a date without `ban` would be noise. */
                until: banning ? Date.now() + banDays * DAY_MS : null,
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
                        {t("Заблокировать игрока")}
                    </Checkbox>
                    {ban && (
                        <>
                            <div className={styles.presets}>
                                {BAN_PRESETS.map((preset) => (
                                    <button
                                        key={preset.days}
                                        className={styles.preset}
                                        onClick={() => setBanDays(preset.days)}
                                        style={{
                                            borderColor:
                                                banDays === preset.days
                                                    ? "var(--danger)"
                                                    : "var(--border)",
                                            background:
                                                banDays === preset.days
                                                    ? "var(--danger)"
                                                    : "transparent",
                                        }}
                                    >
                                        {t(preset.label)}
                                    </button>
                                ))}
                            </div>
                            <TextField
                                placeholder={t("Причина")}
                                value={reason}
                                onInput={setReason}
                            />
                        </>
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
                    {ban && !banned
                        ? t("Откатить и заблокировать")
                        : t("Откатить")}
                </Button>
            )}
        </div>
    );
}
