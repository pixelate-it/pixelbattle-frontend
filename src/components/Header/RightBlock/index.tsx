import { useLocation } from "preact-iso/router";
import { Icon } from "@components";
import { Admin } from "@pages";
import { useModalStore, useProfileStore } from "@stores";
import { UserRole } from "@interfaces";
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
    const inAdmin = path === "/admin";

    return (
        <div className={styles.right_block}>
            {profile.isAuthenticated() ? (
                <button
                    className={!isMobile ? styles.profile : undefined}
                    title={t("Профиль")}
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
                <button
                    class={styles.login}
                    title={t("Войти в аккаунт")}
                    onClick={() => modal.open("Вход в аккаунт", <LoginBody />)}
                >
                    <Icon icon="box-arrow" className={styles.login} size={25} />
                </button>
            )}
            <button
                onClick={() => modal.open("Поиск игроков", <SearchBody />)}
                title={t("Поиск")}
            >
                <Icon icon="search" size={25} />
            </button>
            <button
                onClick={() => modal.open("Настройки", <SettingsBody />)}
                title={t("Настройки")}
            >
                <Icon icon="gear" className={styles.settings} size={25} />
            </button>
            {profile.user && profile.user.role >= UserRole.Academy && (
                <button
                    // Warms the lazy chunk on hover, so the panel has usually
                    // finished downloading by the time the click lands.
                    onMouseEnter={() => Admin.preload()}
                    onClick={() => navigate(inAdmin ? "/" : "/admin")}
                    title={inAdmin ? t("На холст") : t("Панель управления")}
                >
                    <Icon icon="lock" size={25} />
                </button>
            )}
        </div>
    );
}
