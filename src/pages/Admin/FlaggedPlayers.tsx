import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { AppFetch } from "@classes";
import type {
    FlaggedLiveEntry,
    FlaggedSeason,
    FlaggedSeasonEntry,
} from "@interfaces";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

function isLiveEntry(
    entry: FlaggedLiveEntry | FlaggedSeasonEntry,
): entry is FlaggedLiveEntry {
    return "sprt" in entry;
}

/**
 * Read-only triage list - who the calibrated bot-detection signals flagged
 * this season (backend: `GET /stats/seasons/:id/flagged`, Academy+). A click
 * just navigates to the profile, the same way the search bar and every other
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
    const { route: navigate } = useLocation();
    const { t } = useTranslation();

    useEffect(() => {
        AppFetch.flaggedSeason()
            .then(setData)
            .catch(() => setFailed(true));
    }, []);

    return (
        <section className={styles.card}>
            <h2 className={styles.subtitle}>{t("Флагнутые игроки")}</h2>
            <p className={styles.muted}>
                {t(
                    "Статистические сигналы, не приговор - см. профиль игрока для подробностей.",
                )}
            </p>

            {failed && (
                <p className={styles.error}>
                    {t("Не удалось загрузить список")}
                </p>
            )}

            {!failed && !data && (
                <p className={styles.muted}>{t("Загрузка...")}</p>
            )}

            {data && data.entries.length === 0 && (
                <p className={styles.muted}>{t("Пока никого")}</p>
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
                                    {isLiveEntry(entry)
                                        ? [
                                              entry.sprt.reclaimRate ===
                                                  "suspicious" &&
                                                  t("частые реклеймы"),
                                              entry.sprt.runRate ===
                                                  "suspicious" &&
                                                  t("низкий run rate"),
                                          ]
                                              .filter(Boolean)
                                              .join(" · ")
                                        : [
                                              entry.behavior?.flags
                                                  .highReclaimRate &&
                                                  t(
                                                      "частые реклеймы ({{count}})",
                                                      {
                                                          count: String(
                                                              entry.behavior
                                                                  .reclaimCount,
                                                          ),
                                                      },
                                                  ),
                                              entry.behavior?.flags
                                                  .lowRunRate &&
                                                  t(
                                                      "низкий run rate ({{count}} цветов)",
                                                      {
                                                          count: String(
                                                              entry.behavior
                                                                  .distinctColors,
                                                          ),
                                                      },
                                                  ),
                                          ]
                                              .filter(Boolean)
                                              .join(" · ")}
                                </span>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
