import { useEffect, useState } from "preact/hooks";
import { useModalStore, useNotificationsStore } from "@stores";
import type { ErrorResponse } from "@interfaces";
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
    /* The player is already banned, so the form only rolls back. Opened from a
     * banned player's profile, which offers no ban - and a rollback that
     * failed after its ban went through has to be finishable from there once
     * the modal was closed. */
    alreadyBanned?: boolean;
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
export function BanForm({ userId, alreadyBanned = false }: BanFormProps) {
    const [reason, setReason] = useState("");
    const [customDays, setCustomDays] = useState("");
    const [selected, setSelected] = useState<number | null>(1);
    const [rollback, setRollback] = useState(alreadyBanned);
    const [hours, setHours] = useState(3);
    const [preview, setPreview] = useState<number | null>(null);
    const [previewFailed, setPreviewFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    /* The player is banned - opened that way, or the ban went through and
     * only the rollback failed. A second click then has to retry the rollback
     * alone: sending the ban again is refused as AlreadyBanned, and that
     * refusal used to stop the rollback from ever being tried again. */
    const [banned, setBanned] = useState(alreadyBanned);
    const [rollbackFailed, setRollbackFailed] = useState(false);
    const { close } = useModalStore();
    const { addNotification } = useNotificationsStore();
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
        if (!banned && term === undefined) return;

        const until = term != null ? Date.now() + term * 86_400_000 : undefined;

        setBusy(true);

        try {
            // Ban first: it stops the next pixel while the revert is running.
            if (!banned)
                await AppFetch.banUser(userId, reason || null, until).catch(
                    (err: Partial<ErrorResponse>) => {
                        /* Banned already - by another moderator, or by this
                         * one on a profile that had not caught up. Not a reason
                         * to skip the rollback that was asked for; the toast
                         * has already said who is banned. */
                        if (err?.code !== "AlreadyBanned" || !rollback)
                            throw err;
                    },
                );

            if (rollback) {
                /* `ban: false` - they are already banned by the call above, and
                 * that one is what allows a permanent term. */
                const result = await AppFetch.rollbackUser({
                    id: userId,
                    hours,
                    apply: true,
                    ban: false,
                }).catch((err) => {
                    setBanned(true);
                    setRollbackFailed(true);
                    throw err;
                });

                /* The canvas is repaired but the season's recording still
                 * holds the reverted pixels, so the stats and the heat map
                 * keep counting them. Rare, and nothing to retry here - but
                 * not a clean success either. */
                if (result.archived === false)
                    addNotification({
                        type: "error",
                        title: "ban.the_archive_was_not_rewritten",
                        message:
                            "ban.the_canvas_is_restored_but_the_recording_still_counts",
                    });
            }

            close();
        } catch {
            /* AppFetch.processError has already raised the reason as a
             * notification. Swallowed rather than left to propagate: an
             * unhandled rejection out of a click handler is invisible to the
             * moderator, and the modal staying open is the signal that
             * nothing more was applied - `banned` says how far it got. */
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={styles.wrapper}>
            {/* A ban's own fields mean nothing once the player is banned. */}
            {!banned && (
                <BanFields
                    reason={reason}
                    setReason={setReason}
                    customDays={customDays}
                    setCustomDays={setCustomDays}
                    selected={selected}
                    setSelected={setSelected}
                    term={term}
                />
            )}

            <div className={styles.block}>
                {/* Opened for a banned player the form only rolls back, so
                    there is nothing to tick. */}
                {!alreadyBanned && (
                    <Checkbox
                        name="ban-rollback"
                        syncValue={rollback}
                        onChange={setRollback}
                    >
                        {t("ban.roll_back_their_pixels")}
                    </Checkbox>
                )}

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

            {rollbackFailed && (
                <div className={styles.invalid}>
                    {t("ban.banned_but_roll_back_failed")}
                </div>
            )}

            <Button
                onClick={handleSubmit}
                type="danger"
                disabled={busy || (!banned && term === undefined)}
            >
                {rollbackFailed
                    ? t("ban.retry_roll_back")
                    : banned
                      ? t("ban.roll_back")
                      : rollback
                        ? t("ban.ban_and_roll_back")
                        : t("modal.ban")}
            </Button>
        </div>
    );
}

/** The reason and the term - what only a ban that is still to be issued needs. */
function BanFields({
    reason,
    setReason,
    customDays,
    setCustomDays,
    selected,
    setSelected,
    term,
}: {
    reason: string;
    setReason: (value: string) => void;
    customDays: string;
    setCustomDays: (value: string) => void;
    selected: number | null;
    setSelected: (value: number | null) => void;
    term: number | null | undefined;
}) {
    const { t } = useTranslation();

    return (
        <>
            <div className={styles.block}>
                <div>{t("modal.reason")}</div>
                {/* `POST /bans`'s own limit: a longer reason typed in was a
                    validation 400 with the ban not issued. */}
                <TextField
                    placeholder={t("ban.not_specified")}
                    value={reason}
                    onInput={setReason}
                    max={255}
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
        </>
    );
}
