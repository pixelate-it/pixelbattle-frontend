import { useLocation } from "preact-iso/router";
import { Icon } from "@components";
import { Admin } from "@pages";
import {
    loginProvider,
    canOpenAdmin,
    useFeaturesStore,
    useModalStore,
    useProfileStore,
} from "@stores";
import { useIsMobile, useTranslation } from "@hooks";
import { LoginBody } from "./LoginBody";
import { SettingsBody } from "./SettingsBody";
import { SearchBody } from "./SearchBody";
import { config } from "@config";
import styles from "./index.module.css";

export function RightBlock() {
    const profile = useProfileStore();
    const modal = useModalStore();
    const isMobile = useIsMobile();
    const { route: navigate, path } = useLocation();
    const { t } = useTranslation();
    const flagged = useFeaturesStore((s) => s.has("moderation.flagged"));
    const canLogin = useFeaturesStore((s) => loginProvider(s.has) !== null);
    const inAdmin = path === "/admin";

    return (
        <div className={styles.right_block}>
            {profile.isAuthenticated() ? (
                <button
                    className={!isMobile ? styles.profile : undefined}
                    title={t("header.profile")}
                    onClick={() => navigate(`/users/${profile.user!.id}`)}
                >
                    {profile.user?.avatar ? (
                        <img
                            className={styles.avatar}
                            src={
                                new URL(
                                    `/avatars/${profile.user.avatar.slice(0, 2)}/${profile.user.avatar}.png`,
                                    config.url.api,
                                ).href
                            }
                            alt={profile.user.username}
                        />
                    ) : (
                        <Icon icon="person-card" size={25} />
                    )}
                    {!isMobile && (
                        <div className={styles.username}>
                            {profile.user?.username}
                        </div>
                    )}
                </button>
            ) : (
                canLogin && (
                    <button
                        class={styles.login}
                        title={t("header.log_in")}
                        onClick={() =>
                            config.media.help[0] ? modal.open("header.log_in_2", <LoginBody />) : navigate("/login")
                        }
                    >
                        <Icon
                            icon="box-arrow"
                            className={styles.login}
                            size={25}
                        />
                    </button>
                )
            )}
            <button
                onClick={() =>
                    modal.open("header.search_players", <SearchBody />)
                }
                title={t("header.search")}
            >
                <Icon icon="search" size={25} />
            </button>
            <button
                onClick={() => modal.open("common.settings", <SettingsBody />)}
                title={t("common.settings")}
            >
                <Icon icon="gear" className={styles.settings} size={25} />
            </button>
            {canOpenAdmin(profile.user?.role, flagged) && (
                <button
                    // Warms the lazy chunk on hover, so the panel has usually
                    // finished downloading by the time the click lands.
                    onMouseEnter={() => Admin.preload()}
                    onClick={() => navigate(inAdmin ? "/" : "/admin")}
                    title={
                        inAdmin
                            ? t("header.to_the_canvas")
                            : t("header.control_panel")
                    }
                >
                    <Icon icon="lock" size={25} />
                </button>
            )}
        </div>
    );
}
