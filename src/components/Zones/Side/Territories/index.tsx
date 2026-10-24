import { useEffect } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { Checkbox, Icon, WindowBox } from "@components";
import { useTranslation } from "@hooks";
import {
    useInfoStore,
    useProfileStore,
    useTerritoriesStore,
    useTimeTravelStore,
} from "@stores";
import { formatTimeUntil, tagColor } from "@utils";
// The standings rows look exactly like the tags panel's, so they share it.
import list from "../Tags/index.module.css";
import styles from "./index.module.css";

interface TerritoriesProps {
    opened?: boolean;
    onToggle?: (opened: boolean) => void;
}

/**
 * The tag war's standings by territory: who holds how many sectors and the
 * score that has bought them, the transfer window, and the switch for the
 * map layer.
 *
 * Polls only while open, through the store's `watch` - the layer keeps its
 * own watch, so the two can be open together without polling twice.
 */
export function Territories({ opened, onToggle }: TerritoriesProps) {
    const { t, locale } = useTranslation();
    const { route: navigate } = useLocation();

    const map = useTerritoriesStore((state) => state.map);
    const index = useTerritoriesStore((state) => state.index);
    const error = useTerritoriesStore((state) => state.error);
    const visible = useTerritoriesStore((state) => state.visible);
    const toggle = useTerritoriesStore((state) => state.toggle);
    const show = useTerritoriesStore((state) => state.show);
    const watch = useTerritoriesStore((state) => state.watch);

    const travelling = useTimeTravelStore((state) => state.active);
    const ownTag = useProfileStore((state) => state.user?.tag ?? null);

    useEffect(() => {
        if (!opened) return;
        // Polls: the standings move every minute and are not on the socket.
        return watch({ poll: true });
    }, [opened, watch]);

    /* Opening the panel is asking to see the territories, so the layer comes
     * on with it - behind a separate checkbox, a first look at the panel
     * showed standings over a canvas with nothing on it, which read as the
     * feature not working. Only on opening: turned off inside an open panel,
     * it stays off until the next time. Closing leaves it as it is. */
    useEffect(() => {
        if (opened) show();
    }, [opened, show]);

    const now = Date.now();
    const closesAt = map?.transferClosesAt ?? null;

    return (
        <WindowBox title={t("territories.territories")} onToggle={onToggle}>
            <div className={styles.controls}>
                <Checkbox
                    name="territories-layer"
                    syncValue={visible}
                    disabled={travelling}
                    onChange={toggle}
                >
                    <span
                        className={`${styles.toggle} ${
                            travelling ? styles.unavailable : ""
                        }`}
                        title={
                            travelling
                                ? t(
                                      "utilities.not_available_while_viewing_history",
                                  )
                                : undefined
                        }
                    >
                        <Icon icon="flag" />
                        {t("territories.show_on_the_canvas")}
                    </span>
                </Checkbox>
            </div>

            {map && (
                <p className={styles.rules}>
                    {t("territories.rules", {
                        size: String(map.sectorSize),
                        share: String(Math.round(map.holdShare * 100)),
                        minutes: String(Math.round(map.maturityMs / 60_000)),
                    })}
                </p>
            )}

            {closesAt !== null && (
                <p
                    className={`${styles.transfer} ${
                        now >= closesAt ? styles.closed : ""
                    }`}
                >
                    {now < closesAt
                        ? t("territories.transfers_close_time", {
                              time: formatTimeUntil(closesAt, locale, now),
                          })
                        : t("territories.transfers_are_closed")}
                </p>
            )}

            {error && !map ? (
                <p className={list.empty}>{t("territories.couldnt_load")}</p>
            ) : !map || !index ? (
                <p className={list.empty}>{t("common.loading")}</p>
            ) : map.scores.length === 0 ? (
                <p className={list.empty}>
                    {t("territories.nobody_holds_a_sector_yet")}
                </p>
            ) : (
                <ol className={list.list}>
                    {map.scores.map((score, rank) => {
                        const tag = index.tag(score.tag);
                        const gone = tag?.disbanded ?? false;
                        const className = `${list.row} ${
                            ownTag?.id === score.tag ? list.own : ""
                        }`;

                        const content = (
                            <>
                                <span className={list.rank}>{rank + 1}</span>

                                <span
                                    className={`${list.name} ${
                                        gone ? list.gone : ""
                                    }`}
                                    style={{
                                        "--tag-color": tagColor(tag?.color),
                                    }}
                                >
                                    {tag?.name ?? t("tags.untagged")}
                                </span>

                                {/* Sectors held now, and the season's score
                                    behind them - the score is what ranks. */}
                                <span
                                    className={styles.score}
                                    title={t("territories.sectors_and_score")}
                                >
                                    <span className={styles.sectors}>
                                        {score.sectors.toLocaleString()}
                                    </span>
                                    {Math.round(score.score).toLocaleString()}
                                </span>
                            </>
                        );

                        return (
                            <li key={score.tag}>
                                {gone || !tag ? (
                                    <div
                                        className={className}
                                        title={
                                            gone
                                                ? t("common.tag_disbanded")
                                                : undefined
                                        }
                                    >
                                        {content}
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className={className}
                                        onClick={() =>
                                            navigate(`/tags/${score.tag}`)
                                        }
                                    >
                                        {content}
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}
        </WindowBox>
    );
}

/** Hidden for a season without the tag war, like the tags panel. */
export function TerritoriesPanel(props: TerritoriesProps) {
    const tagsEnabled = useInfoStore(
        (state) => state.info?.tagsEnabled !== false,
    );

    if (!tagsEnabled) return null;

    return <Territories {...props} />;
}
