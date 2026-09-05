import { useEffect, useState } from "preact/hooks";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import { AppFetch } from "@classes";
import { Button, Checkbox, TextField } from "@components";
import { dateLocale } from "@utils";
import styles from "./index.module.css";

const PRESETS = [
    { label: "ban.1_day", days: 1 },
    { label: "ban.3_days", days: 3 },
    { label: "ban.7_days", days: 7 },
    { label: "ban.14_days", days: 14 },
    { label: "ban.30_days", days: 30 },
    { label: "ban.forever", days: null },
];

/* Windows the rollback route accepts - ROLLBACK_MAX_HOURS caps it at 24 by
 * default, so nothing offered here can be refused out of hand. */
const ROLLBACK_PRESETS = [
    { label: "ban.1_hour", hours: 1 },
    { label: "common.3_hours", hours: 3 },
    { label: "ban.6_hours", hours: 6 },
    { label: "ban.12_hours", hours: 12 },
    { label: "ban.24_hours", hours: 24 },
];

/* Each preview is a full replay of the season recording on the server, so
 * clicking through the presets must not fire one per click. */
const PREVIEW_DEBOUNCE_MS = 500;

/**
 * The term the form is currently describing, in days.
 *
 * `null` is a permanent ban; `undefined` means what was typed is not a term at
 * all. The custom field used to go through `parseInt` unchecked, and `min={1}`
 * is only a hint the browser renders, not a constraint on the value - so `-5`
 * or `0` produced a ban that had already expired when it arrived, and `1.5` a
 * term nobody asked for.
 *
 * The integer check also covers `NaN`, which would have made `until` NaN and
 * been sent as `null` - the wire encoding for *permanent*. That path is
 * defensive rather than load-bearing: a number input reports "" for text it
 * cannot represent, so it never reaches here unless the field's type changes.
 */
function banDays(custom: string, preset: number | null) {
    if (custom === "") return preset;

    const days = Number(custom);

    return Number.isInteger(days) && days >= 1 ? days : undefined;
}

interface BanFormProps {
    userId: string;
}

/**
 * Bans a player, optionally reverting what they painted first.
 *
 * The two live together because they are one decision in practice - a ban stops
 * the next pixel, the rollback deals with the ones already on the canvas, and a
 * moderator reaching for one almost always wants to consider the other.
 *
 * The pixel count is fetched before anything is applied and shown next to the
 * button. It is the only warning between "revert this vandal" and "erase an
 * afternoon of somebody else's art", so it is never skipped.
 */
export function BanForm({ userId }: BanFormProps) {
    const [reason, setReason] = useState("");
    const [customDays, setCustomDays] = useState("");
    const [selected, setSelected] = useState<number | null>(1);
    const [rollback, setRollback] = useState(false);
    const [hours, setHours] = useState(3);
    const [preview, setPreview] = useState<number | null>(null);
    const [previewFailed, setPreviewFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const { close } = useModalStore();
    const { t, locale } = useTranslation();

    // Not `days` - the preset map below binds that name to each preset's own
    // term, and shadowing it there would read as a bug even though it isn't.
    const term = banDays(customDays, selected);

    useEffect(() => {
        if (!rollback) {
            setPreview(null);
            return;
        }

        // Stale the moment the window changes, so blank it rather than leave a
        // count that describes a different period next to the button.
        setPreview(null);
        setPreviewFailed(false);

        let live = true;

        const timer = setTimeout(() => {
            AppFetch.rollbackUser({ id: userId, hours, apply: false })
                .then((result) => live && setPreview(result.pixels))
                /* Never leave it reading "Считаем..." - a rate-limited or
                 * failed preview has to say so, or the moderator waits for a
                 * number that is not coming. AppFetch has already toasted the
                 * reason. */
                .catch(() => live && setPreviewFailed(true));
        }, PREVIEW_DEBOUNCE_MS);

        return () => {
            live = false;
            clearTimeout(timer);
        };
    }, [rollback, hours, userId]);

    const handleSubmit = async () => {
        if (term === undefined) return;

        const until =
            term !== null ? Date.now() + term * 86_400_000 : undefined;

        setBusy(true);

        try {
            // Ban first: it stops the next pixel while the revert is running.
            await AppFetch.banUser(userId, reason || null, until);

            if (rollback) {
                /* `ban: false` - they are already banned by the call above, and
                 * that one is what allows a permanent term. */
                await AppFetch.rollbackUser({
                    id: userId,
                    hours,
                    apply: true,
                    ban: false,
                });
            }

            close();
        } catch {
            /* AppFetch.processError has already raised the reason as a
             * notification. Swallowed rather than left to propagate: an
             * unhandled rejection out of a click handler is invisible to the
             * moderator, and the modal staying open is the signal that
             * nothing was applied. */
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={styles.wrapper}>
            <div className={styles.block}>
                <div>{t("modal.reason")}</div>
                <TextField
                    placeholder={t("ban.not_specified")}
                    value={reason}
                    onInput={setReason}
                />
            </div>
            <div className={styles.block}>
                <div>{t("ban.duration")}</div>
                <div className={styles.presets}>
                    {PRESETS.map(({ label, days }) => (
                        <button
                            key={label}
                            onClick={() => {
                                setSelected(days);
                                setCustomDays("");
                            }}
                            className={styles.preset}
                            style={{
                                borderColor:
                                    selected === days && customDays === ""
                                        ? "var(--danger)"
                                        : "var(--border)",
                                background:
                                    selected === days && customDays === ""
                                        ? "var(--danger)"
                                        : "transparent",
                            }}
                        >
                            {t(label)}
                        </button>
                    ))}
                    <TextField
                        placeholder={t("ban.custom_duration_days")}
                        type="number"
                        min={1}
                        value={customDays}
                        onInput={(e) => {
                            setCustomDays(e);
                            setSelected(null);
                        }}
                    />
                </div>

                {/* Said out loud rather than left as a dead button - the field
                    is the one place a moderator can type a term that is not
                    one. */}
                {term === undefined && (
                    <div className={styles.invalid}>
                        {t(
                            "ban.a_term_in_days_must_be_a_whole_number_at_least_1",
                        )}
                    </div>
                )}
            </div>

            <div className={styles.block}>
                <Checkbox
                    name="ban-rollback"
                    syncValue={rollback}
                    onChange={setRollback}
                >
                    {t("ban.roll_back_their_pixels")}
                </Checkbox>

                {rollback && (
                    <>
                        <div className={styles.presets}>
                            {ROLLBACK_PRESETS.map((preset) => (
                                <button
                                    key={preset.hours}
                                    className={styles.preset}
                                    onClick={() => setHours(preset.hours)}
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
                        <div className={styles.preview}>
                            {previewFailed
                                ? t("ban.could_not_count_try_again")
                                : preview === null
                                  ? t("ban.counting")
                                  : preview === 0
                                    ? t(
                                          "ban.no_pixels_of_theirs_in_this_period",
                                      )
                                    : t("ban.count_px_will_be_rolled_back", {
                                          count: preview.toLocaleString(
                                              dateLocale(locale),
                                          ),
                                      })}
                        </div>
                    </>
                )}
            </div>

            <Button
                onClick={handleSubmit}
                type="danger"
                disabled={busy || term === undefined}
            >
                {rollback ? t("ban.ban_and_roll_back") : t("modal.ban")}
            </Button>
        </div>
    );
}
