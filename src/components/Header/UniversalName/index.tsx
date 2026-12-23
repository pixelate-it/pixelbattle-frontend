import { useLocation } from "preact-iso/router";
import { Dropdown, Icon, Parameter, type IconProps } from "@components";
import { Modes } from "./Modes";
import { GameStatus, WebSocketStatus } from "@interfaces";
import { useInfoStore, usePlaceStore, useWebsocketStore } from "@stores";
import { useTranslation } from "@hooks";
import { config } from "@config";
import styles from "./index.module.css";

/* The icon only says "being played" or "not being played" - the statuses
 * that are neither Running nor Ended differ in the tooltip alone, which is
 * where the distinction is actually worth reading. */
const STATUS_LABELS: Record<GameStatus, string> = {
    [GameStatus.Scheduled]: "common.the_season_hasnt_started_yet",
    [GameStatus.Running]: "header.the_season_is_running",
    [GameStatus.Ended]: "header.the_season_is_over",
    [GameStatus.Cancelled]: "header.the_season_was_cancelled",
};

/**
 * config.media's own second element is a full sentence ("YouTube канал
 * Pixelate It!") meant for a tooltip, not a row label - kept as the title
 * attribute below, while this is what's actually printed beside the icon.
 */
const MEDIA_LABELS: Record<string, string> = {
    youtube: "YouTube",
    discord: "Discord",
    github: "GitHub",
    help: "header.help",
};

export function UniversalName() {
    const { path } = useLocation();
    const info = useInfoStore();
    const place = usePlaceStore();
    // Selected rather than the whole store: the ping loop writes
    // lastRTT/averageRTT/jitter here every 5s, none of which this component
    // reads, and a no-selector subscription re-renders on every one of those
    // writes for as long as the always-mounted header stays on screen.
    const status = useWebsocketStore((state) => state.status);
    const { t } = useTranslation();

    // "/users/:id" and "/tags/:id" are also served by Home (each overlays a
    // modal on top of the same canvas), so they count as active too -
    // otherwise the header falls back to "Pixel Battle", and drops the season
    // status and the online count with it, for as long as one is open.
    const isActive =
        (path === "/" ||
            path.startsWith("/users/") ||
            path.startsWith("/tags/")) &&
        info.info &&
        place.image;

    /* The online count is only true while the socket that feeds it is up, so
     * the dot beside it carries the connection's state rather than a second
     * indicator competing for the same corner. */
    const connecting = status === WebSocketStatus.CONNECTING;
    const live = status === WebSocketStatus.ACTIVE;

    const isRunning = info.isRunning();
    /* "Not running" is what the flag stands for, so an unknown status - a
     * backend newer than this build - reads as that rather than as nothing. */
    const statusLabel =
        STATUS_LABELS[info.info?.status as GameStatus] ??
        STATUS_LABELS[GameStatus.Ended];

    return (
        <Dropdown
            name={
                <div className={styles.name_wrapper} title={t("header.about_the_game")}>
                    {isActive && (
                        <div
                            title={t(statusLabel)}
                            className={`${styles.status} ${
                                isRunning ? styles.status_running : ""
                            }`}
                        >
                            <Icon
                                icon={isRunning ? "lightning-charge" : "flag"}
                                size={20}
                            />
                        </div>
                    )}
                    <h1 className={styles.name}>
                        {isActive ? info.info!.name : "Pixel Battle"}
                    </h1>
                    {isActive && (
                        <div
                            title={t(
                                live
                                    ? "common.online"
                                    : connecting
                                      ? "header.connecting"
                                      : "header.no_connection",
                            )}
                            className={styles.online}
                        >
                            <div
                                className={`${styles.online_icon} ${
                                    live
                                        ? ""
                                        : connecting
                                          ? styles.online_icon_connecting
                                          : styles.online_icon_offline
                                }`}
                            />
                            {info.info!.online.toString()}
                        </div>
                    )}
                </div>
            }
            className={styles.wrapper}
        >
            {isActive && (
                <>
                    <div className={styles.params}>
                        <Parameter
                            label={t("header.cooldown")}
                            value={info.info!.cooldown + t("common.ms")}
                        />
                        <Parameter
                            label={t("header.size")}
                            value={
                                place.image!.size.x + "x" + place.image!.size.y
                            }
                        />
                        {/* <Parameter
                            label="common.online"
                            value={info.info!.online.toString()}
                        /> */}
                    </div>
                    {/* Draws nothing on a season without modes, so an ordinary
                        season's dropdown is unchanged. */}
                    <Modes />
                </>
            )}
            <div className={styles.icons}>
                {Object.entries(config.media).filter(([, [href]]) => href).map(([name, [href, title]]) => (
                    <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        key={name}
                        title={t(title)}
                        className={styles.mediaLink}
                    >
                        <Icon icon={name as IconProps["icon"]} size={18} />
                        <span>{t(MEDIA_LABELS[name] ?? name)}</span>
                    </a>
                ))}
            </div>
        </Dropdown>
    );
}
