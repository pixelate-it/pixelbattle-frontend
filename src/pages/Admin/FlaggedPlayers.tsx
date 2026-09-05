import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { clamp, debounce } from "es-toolkit";
import { AppFetch } from "@classes";
import { Button, TextField } from "@components";
import type { FlaggedEntry, FlaggedSeason } from "@interfaces";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/** Matches the backend's own default (`flagged.route.ts`) - one round trip
 * either way, no reason for the two to disagree. */
const PAGE_SIZE = 25;
/** `flagged.route.ts` caps this endpoint at 5 requests/second - flipping
 * through pages (or a fat-fingered jump) faster than that would 429 without
 * this. Debounced rather than throttled on purpose: a user landing on a
 * page is what should fetch, not every page they passed on the way there. */
const DEBOUNCE_MS = 350;

/**
 * Read-only triage list - who the running season's calibrated SPRT read
 * flagged (backend: `GET /stats/seasons/:id/flagged`, Academy+), with the
 * evidence behind each call inline rather than a bare label. A click just
 * navigates to the profile, the same way the search bar and every other
 * player reference on this site does - `Home`'s effect on `/users/:id` is
 * what actually opens `ProfileView`, so this owns none of that itself.
 *
 * Deliberately the only thing on this page that is not `isAdmin`-gated: it
 * hands back a list to look at, not a lever to pull - banning or rolling a
 * player back still needs Moderator+ from their own profile.
 */
export function FlaggedPlayers() {
    const [data, setData] = useState<FlaggedSeason | null>(null);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(0);
    /* Free-typed page-jump text, separate from `page` - a half-typed number
     * ("2" on the way to "20") must not fetch on every keystroke. */
    const [pageInput, setPageInput] = useState("1");
    const { route: navigate } = useLocation();
    const { t } = useTranslation();

    const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : null;

    // Kept in sync so the debounced fetch below can tell a stale response
    // (a slower earlier page landing after a faster later one) from a
    // current one - closing over `page` directly would read whatever it was
    // when the debounced function was created, not when it fires.
    const pageRef = useRef(page);
    useEffect(() => {
        pageRef.current = page;
        setPageInput(String(page + 1));
    }, [page]);

    const load = useMemo(
        () =>
            debounce((target: number) => {
                setLoading(true);
                setFailed(false);

                AppFetch.flaggedSeason("current", PAGE_SIZE, target * PAGE_SIZE)
                    .then((res) => {
                        if (target !== pageRef.current) return;
                        setData(res);
                    })
                    .catch(() => {
                        if (target !== pageRef.current) return;
                        setFailed(true);
                    })
                    .finally(() => {
                        if (target === pageRef.current) setLoading(false);
                    });
            }, DEBOUNCE_MS),
        [],
    );

    useEffect(() => {
        load(page);
        return () => load.cancel();
    }, [page, load]);

    const lastPage = data ? Math.ceil(data.total / PAGE_SIZE) - 1 : 0;

    /* Jumping to an absolute target (the page-input form) doesn't depend on
     * the page navigated *from*, so reading `data` from the render closure
     * is fine here. */
    const goToPage = (next: number) => {
        if (!data) return;
        setPage(clamp(next, 0, lastPage));
    };

    /* Prev/Next step *relative to whatever page it lands on*, which a plain
     * `goToPage(page + 1)` gets wrong under rapid clicks: several clicks
     * dispatched inside one tick all read the same not-yet-updated `page`
     * from the closure and compute the same target, so five fast clicks
     * only ever advanced by one. The functional updater reads Preact's own
     * pending value instead, so each click always steps from where the one
     * before it left off, batched or not. */
    const step = (delta: number) => {
        if (!data) return;
        setPage((prev) => clamp(prev + delta, 0, lastPage));
    };

    const submitPageInput = (event: SubmitEvent) => {
        event.preventDefault();
        const parsed = Number(pageInput);
        if (Number.isInteger(parsed) && parsed >= 1) goToPage(parsed - 1);
    };

    /* The reason line for one flagged account - the evidence behind `sprt`,
     * not just the verdict. Only the signal(s) that actually read
     * "suspicious" are shown - a runRate of "ordinary" or "undecided" isn't
     * why this account is in the list, so its number would be noise here. */
    const describeViolation = (entry: FlaggedEntry) =>
        [
            entry.sprt.reclaimRate === "suspicious" &&
                t("admin.often_takes_pixels_back_count_times", {
                    count: String(entry.reclaimCount),
                }),
            entry.sprt.runRate === "suspicious" &&
                t("admin.rarely_repeats_a_color_count_distinct", {
                    count: String(entry.distinctColors),
                }),
        ]
            .filter((reason): reason is string => reason !== false)
            .join(" · ");

    return (
        <section className={styles.card}>
            <h2 className={styles.subtitle}>{t("admin.flagged_players")}</h2>
            <p className={styles.muted}>
                {t(
                    "admin.statistical_signals_not_a_verdict_see_the_players",
                )}
            </p>

            {failed && (
                <p className={styles.error}>
                    {t("admin.couldnt_load_the_list")}
                </p>
            )}

            {!failed && !data && (
                <p className={styles.muted}>{t("common.loading")}</p>
            )}

            {data && !data.running && (
                <p className={styles.muted}>
                    {t("admin.the_season_isnt_running_right_now_theres_nothing_t")}
                </p>
            )}

            {data && data.running && data.entries.length === 0 && (
                <p className={styles.muted}>{t("admin.nobody_yet")}</p>
            )}

            {data && data.entries.length > 0 && (
                <ul className={styles.list}>
                    {data.entries.map((entry) => (
                        <li
                            key={entry.user.id}
                            className={styles.item}
                            onClick={() => navigate(`/users/${entry.user.id}`)}
                            style={{ cursor: "pointer" }}
                        >
                            <div className={styles.itemInfo}>
                                <strong>
                                    {entry.user.username ?? entry.user.id}
                                </strong>
                                <span className={styles.muted}>
                                    {describeViolation(entry)}
                                </span>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {data && totalPages !== null && totalPages > 1 && (
                <div className={styles.actions}>
                    <Button
                        onClick={() => step(-1)}
                        disabled={page === 0 || loading}
                    >
                        {t("admin.back")}
                    </Button>

                    <form
                        onSubmit={submitPageInput}
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.5em",
                        }}
                    >
                        <span className={styles.muted}>{t("admin.page")}</span>
                        <TextField
                            type="number"
                            placeholder="1"
                            value={pageInput}
                            onInput={setPageInput}
                            min={1}
                            max={totalPages}
                        />
                        <span className={styles.muted}>
                            {t("admin.of_total", { total: String(totalPages) })}
                        </span>
                    </form>

                    <Button
                        onClick={() => step(1)}
                        disabled={page + 1 >= totalPages || loading}
                    >
                        {t("admin.next")}
                    </Button>
                </div>
            )}
        </section>
    );
}
