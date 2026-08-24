import { useEffect, useState } from "preact/hooks";
import { AppFetch } from "@classes";
import type { UserStats } from "@interfaces";
import { useTranslation } from "@hooks";
import { dateLocale, formatDate } from "@utils";
import { Achievements } from "../Achievements";
import { BehaviorFlags } from "./BehaviorFlags";
import styles from "./index.module.css";

/** Seasons shown before the list is cut off. */
const VISIBLE_SEASONS = 5;

interface StatsProps {
    userId: string;
}

/**
 * Lifetime totals, achievements, and the seasons behind them.
 *
 * Fetched here rather than folded into the profile response: a profile is
 * opened constantly (every pixel-info click) while the stats are three
 * collections deep, and only this panel ever needs them.
 */
export function Stats({ userId }: StatsProps) {
    const [stats, setStats] = useState<UserStats | null>(null);
    const [failed, setFailed] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const { t, locale } = useTranslation();

    useEffect(() => {
        let live = true;

        setStats(null);
        setFailed(false);

        AppFetch.userStats(userId)
            .then((res) => live && setStats(res))
            .catch(() => live && setFailed(true));

        // A profile can be swapped while a request is in flight.
        return () => {
            live = false;
        };
    }, [userId]);

    /* Silent on failure: stats are supplementary, and a player with no
     * finished season yet has none - neither is worth an error in a profile. */
    if (failed) return null;

    if (!stats) {
        return <div className={styles.empty}>{t("Загрузка...")}</div>;
    }

    const { lifetime, seasons } = stats;

    if (!lifetime.seasons && !seasons.length && !lifetime.achievements.length) {
        return (
            <div className={styles.empty}>
                {t("Ещё не участвовал ни в одном завершённом сезоне")}
            </div>
        );
    }

    const shown = expanded ? seasons : seasons.slice(0, VISIBLE_SEASONS);

    return (
        <div className={styles.wrapper}>
            <div className={styles.totals}>
                {[
                    [t("Поставлено"), lifetime.placed],
                    [t("Осталось"), lifetime.survived],
                    [t("Сезонов"), lifetime.seasons],
                ].map(([label, value]) => (
                    <div className={styles.total} key={label}>
                        <div className={styles.value}>
                            {value.toLocaleString(dateLocale(locale))}
                        </div>
                        <div className={styles.label}>{label}</div>
                    </div>
                ))}
            </div>

            <Achievements achievements={lifetime.achievements} />

            {shown.length > 0 && (
                <div className={styles.seasons}>
                    {shown.map((season) => (
                        <div className={styles.season} key={season.game}>
                            <div className={styles.name}>
                                {season.name ?? t("Сезон")}
                                {season.endedAt !== null && (
                                    <span className={styles.date}>
                                        {formatDate(season.endedAt, locale)}
                                    </span>
                                )}
                            </div>
                            <div className={styles.numbers}>
                                {season.behavior && (
                                    <BehaviorFlags
                                        behavior={season.behavior}
                                    />
                                )}
                                <span title={t("Место")}>#{season.rank}</span>
                                <span title={t("Поставлено")}>
                                    {season.placed.toLocaleString(
                                        dateLocale(locale),
                                    )}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {seasons.length > VISIBLE_SEASONS && (
                <button
                    type="button"
                    className={styles.more}
                    onClick={() => setExpanded((prev) => !prev)}
                >
                    {expanded
                        ? t("Свернуть")
                        : t("Ещё {{count}}", {
                              count: String(seasons.length - VISIBLE_SEASONS),
                          })}
                </button>
            )}
        </div>
    );
}
