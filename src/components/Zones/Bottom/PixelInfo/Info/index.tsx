import type { PixelInfo } from "@interfaces";
import { useRelativeTime, useTranslation } from "@hooks";
import { config } from "@config";
import { accentColor, dateLocale, formatDate, tagColor } from "@utils";
import styles from "./index.module.css";

export function Info({ info }: { info: PixelInfo | null | "loading" }) {
    const { t, locale } = useTranslation();

    /* Self-updating, so a freshly placed pixel counts "1 second ago", "2
     * seconds ago" while the cursor rests on it - no refetch involved. Called
     * before the early returns so the hook order stays stable across the
     * empty, loading and loaded renders. */
    const loaded = info !== null && info !== "loading" ? info : null;

    // Null for a bounded time: "до 12 июля" is a fixed date, nothing to tick.
    const relative = useRelativeTime(
        loaded?.placedAtExact === false ? null : loaded?.placedAt,
        locale,
    );

    if (info === null) {
        return (
            <div className={[styles.wrapper, styles.empty].join(" ")}>
                {t("Пусто")}
            </div>
        );
    }

    if (info === "loading") {
        return (
            <div
                className={styles.wrapper}
                style={{
                    opacity: info ? 1 : 0,
                }}
            >
                {t("Загрузка...")}
            </div>
        );
    }

    const author = info.author;
    const system = info.system;
    const placedAt = info.placedAt;
    /* Defaults to an exact reading so an older backend, which sends placedAt
     * without the flag, still renders "3 часа назад". */
    const exact = info.placedAtExact ?? true;

    return (
        <div className={styles.wrapper}>
            <p className={styles.info}>
                {/* A mode is not a player and must not read as one: same slot,
                    its own colour, and named rather than left blank. Without
                    this an infected pixel says "Без автора", which is what a
                    moderator fill says - a different thing entirely. */}
                <strong
                    className={styles.author}
                    style={{
                        "--color": system
                            ? accentColor(system.accent)
                            : author
                              ? config.roleColors[author.role]
                              : null,
                    }}
                >
                    {system
                        ? t(system.name)
                        : (author?.username ?? t("Без автора"))}
                </strong>
                {info.tag && (
                    /* In the team's own color, run through tagColor first -
                     * the bar sits on a black panel and a tag is free to be
                     * black, which would leave the name invisible next to a
                     * "#" that still rendered. */
                    <span
                        className={styles.tag}
                        style={{ "--tag-color": tagColor(info.tag.color) }}
                    >
                        {info.tag.name}
                    </span>
                )}
            </p>
            {placedAt != null && (
                /* Whichever wording is used loses the actual moment - keep it
                 * on the title for anyone who wants it, and let <time> carry
                 * the machine-readable value. */
                <time
                    className={styles.placedAt}
                    dateTime={new Date(placedAt).toISOString()}
                    title={new Date(placedAt).toLocaleString(
                        dateLocale(locale),
                    )}
                >
                    {exact
                        ? relative
                        : /* Only an upper bound: the pixel survived a canvas
                           * expansion, so all the server can prove is that it
                           * was already there by then. */
                          t("до {{date}}", {
                              date: formatDate(placedAt, locale),
                          })}
                </time>
            )}
        </div>
    );
}
