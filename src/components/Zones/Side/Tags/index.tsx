import { useEffect } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { WindowBox } from "@components";
import { useTranslation } from "@hooks";
import { useInfoStore, useProfileStore, useTagsStore } from "@stores";
import { config } from "@config";
import { TagCreate } from "./TagCreate";
import styles from "./index.module.css";

interface TagsProps {
    opened?: boolean;
    onToggle?: (opened: boolean) => void;
}

export function Tags({ opened, onToggle }: TagsProps) {
    const { t } = useTranslation();
    const { route: navigate } = useLocation();

    const standings = useTagsStore((state) => state.standings);
    const error = useTagsStore((state) => state.error);
    const fetchStandings = useTagsStore((state) => state.fetchStandings);

    const viewer = useProfileStore((state) => state.user);
    const ownTag = viewer?.tag ?? null;

    useEffect(() => {
        /* Only poll while the panel is actually open. The v4 version polled
         * unconditionally, which meant a full canvas scan every 30s on the
         * server for every visitor who never opened it. */
        if (!opened) return;

        void fetchStandings();

        const timer = setInterval(
            () => void fetchStandings(),
            config.time.update.tags,
        );

        return () => clearInterval(timer);
    }, [opened, fetchStandings]);

    const rows = standings?.tags ?? [];
    const total = standings?.pixels.used ?? 0;

    return (
        <WindowBox title={t("Теги")} onToggle={onToggle}>
            {error && !standings ? (
                <p className={styles.empty}>{t("Не удалось загрузить теги")}</p>
            ) : !standings ? (
                <p className={styles.empty}>{t("Загрузка...")}</p>
            ) : rows.length === 0 ? (
                <p className={styles.empty}>{t("Пока никто не закрасил")}</p>
            ) : (
                <ol className={styles.list}>
                    {rows.map((tag, index) => (
                        <li
                            key={tag.id}
                            className={`${styles.row} ${
                                ownTag?.id === tag.id ? styles.own : ""
                            }`}
                        >
                            <span className={styles.rank}>{index + 1}</span>

                            <button
                                type="button"
                                className={styles.name}
                                style={{ "--tag-color": tag.colour }}
                                onClick={() => navigate(`/tags/${tag.id}`)}
                            >
                                {tag.name ?? t("Без тега")}
                            </button>

                            {/* Share of attributed pixels, as a bar behind the
                                count - reads at a glance without a legend. */}
                            <span className={styles.count}>
                                <span
                                    className={styles.bar}
                                    style={{
                                        width: total
                                            ? `${(tag.count / total) * 100}%`
                                            : "0%",
                                    }}
                                />
                                <span className={styles.value}>
                                    {tag.count.toLocaleString()}
                                </span>
                            </span>
                        </li>
                    ))}
                </ol>
            )}

            {/* The way in. Without it a freshly founded tag is unreachable:
                it holds no pixels, so it never appears in the standings
                above - not even for the person who created it. */}
            <div className={styles.footer}>
                {!viewer ? (
                    <p className={styles.hint}>
                        {t("Войдите, чтобы создать или выбрать тег")}
                    </p>
                ) : ownTag ? (
                    <button
                        type="button"
                        className={styles.mine}
                        style={{ "--tag-color": ownTag.colour }}
                        onClick={() => navigate(`/tags/${ownTag.id}`)}
                    >
                        <span className={styles.mineLabel}>{t("Ваш тег")}</span>
                        <span className={styles.mineName}>{ownTag.name}</span>
                    </button>
                ) : (
                    <TagCreate />
                )}
            </div>
        </WindowBox>
    );
}

/**
 * Hides the panel entirely for a season running without a tag war - a
 * leaderboard that can only ever read zero is worse than no panel.
 */
export function TagsPanel(props: TagsProps) {
    const tagsEnabled = useInfoStore(
        (state) => state.info?.tagsEnabled !== false,
    );

    if (!tagsEnabled) return null;

    return <Tags {...props} />;
}
