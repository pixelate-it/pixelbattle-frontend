import type { PixelInfo } from "@interfaces";
import { useRelativeTime, useTranslation } from "@hooks";
import { config } from "@config";
import { accentColor, dateLocale, tagColor } from "@utils";
import { useTerritoriesShown, useTerritoriesStore } from "@stores";
import styles from "./index.module.css";

export function Info({ info }: { info: PixelInfo | null | "loading" }) {
    const { t, locale } = useTranslation();

    /* Self-updating, so a freshly placed pixel counts "1 second ago", "2
     * seconds ago" while the cursor rests on it - no refetch involved. Called
     * before the early returns so the hook order stays stable across the
     * empty, loading and loaded renders. */
    const loaded = info !== null && info !== "loading" ? info : null;

    const relative = useRelativeTime(loaded?.placedAt, locale);

    /* Only while the layer is on show: the bar is a pixel's readout first, and
     * a line about sectors nobody asked to see is clutter in it - as is
     * today's holder over a canvas from the past. */
    const shown = useTerritoriesShown();
    const index = useTerritoriesStore((state) => state.index);
    const territories = shown ? index : null;

    if (info === null) {
        return (
            <div className={[styles.wrapper, styles.empty].join(" ")}>
                {t("zones.empty")}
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
                {t("common.loading")}
            </div>
        );
    }

    const author = info.author;
    const system = info.system;
    const placedAt = info.placedAt;

    const sector = territories?.sectorAt(info) ?? null;
    const holder = territories?.tag(sector?.holder ?? null) ?? null;

    return (
        <div className={styles.wrapper}>
            <p className={styles.info}>
                {/* A mode is not a player and must not read as one: same slot,
                    its own color, and named rather than left blank. Without
                    this an infected pixel says "zones.no_author", which is what a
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
                        : (author?.username ?? t("zones.no_author"))}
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
                    {relative}
                </time>
            )}
            {territories && (
                <span className={styles.sector}>
                    {holder && sector ? (
                        <>
                            {t("territories.sector_of")}
                            <span
                                className={styles.tag}
                                style={{
                                    "--tag-color": tagColor(holder.color),
                                }}
                            >
                                {holder.name}
                            </span>
                            {` · ${Math.round(sector.share * 100)}%`}
                        </>
                    ) : (
                        t("territories.sector_unclaimed")
                    )}
                </span>
            )}
        </div>
    );
}
