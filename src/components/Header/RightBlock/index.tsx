import { Icon, ProfileView } from "@components";
import { useModalStore, useProfileStore } from "@stores";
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
    const { t } = useTranslation();

    return (
        <div className={styles.right_block}>
            {profile.isAuthenticated() ? (
                <button
                    title={t("Профиль")}
                    onClick={() =>
                        modal.open(
                            "Профиль",
                            <ProfileView profile={profile.user!} />
                        )
                    }
                >
                    {isMobile ? (
                        profile.user?.avatar ? (
                            <img
                                className={styles.avatar}
                                src={
                                    new URL(
                                        `/avatars/${profile.user.avatar.slice(0, 2)}/${profile.user.avatar}.png`,
                                        config.url.api
                                    ).href
                                }
                                alt={profile.user.username}
                            />
                        ) : (
                            <Icon icon="person-card" size={25} />
                        )
                    ) : (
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
        </div>
    );
}
