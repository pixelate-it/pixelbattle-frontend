import { useState, useEffect } from "preact/hooks";
import { useLocation } from "wouter-preact";
import { BanForm, Button, ConfirmDialog } from "@components";
import { useProfileStore, useModalStore } from "@stores";
import { UserRole, type Ban, type ProfileInfo } from "@interfaces";
import { useTranslation } from "@hooks";
import { AppFetch } from "@classes";
import { Snowflake } from "@shared";
import { config } from "@config";
import styles from "./index.module.css";

interface ProfileViewProps {
    profile: ProfileInfo | Promise<ProfileInfo | null>;
}

export function ProfileView({ profile }: ProfileViewProps) {
    const [resolvedProfile, setResolvedProfile] = useState<ProfileInfo | null>(
        profile instanceof Promise ? null : profile
    );
    const [banned, setBanned] = useState<Ban | null>(null);
    const [loading, setLoading] = useState(profile instanceof Promise);
    const { user } = useProfileStore();
    const { open, close } = useModalStore();
    const [, navigate] = useLocation();
    const { t, locale } = useTranslation();
    const dateLocale = locale === "ru" ? "ru-RU" : "en-US";

    useEffect(() => {
        if (profile instanceof Promise) {
            setLoading(true);

            profile
                .then((res) => {
                    setResolvedProfile(res);
                })
                .finally(() => setLoading(false));
        }
    }, [profile]);

    useEffect(() => {
        if (!resolvedProfile?.banned) return;

        AppFetch.checkBan(resolvedProfile.banned)
            .then(setBanned)
            .catch(() => setBanned(null));
    }, [resolvedProfile?.banned]);

    if (loading) {
        return <div className={styles.wrapper}>{t("Загрузка...")}</div>;
    }

    if (!resolvedProfile) {
        return (
            <div className={styles.wrapper}>
                {t("Не удалось загрузить профиль")}
            </div>
        );
    }

    return (
        <div className={styles.wrapper}>
            <div className={styles.block}>
                <div className={styles.header}>
                    {resolvedProfile.avatar && (
                        <img
                            className={styles.avatar}
                            src={
                                new URL(
                                    `/avatars/${resolvedProfile.avatar.slice(0, 2)}/${resolvedProfile.avatar}.png`,
                                    config.url.api
                                ).href
                            }
                            alt={resolvedProfile.username}
                        />
                    )}
                    <div className={styles.business}>
                        <div
                            className={styles.username}
                            style={{
                                "--color": {
                                    [UserRole.User]: null,
                                    [UserRole.RESERVED_1]: null,
                                    [UserRole.RESERVED_2]: null,
                                    [UserRole.RESERVED_3]: null,
                                    [UserRole.Academy]: "#5bc4f5",
                                    [UserRole.Moderator]: "#f5c842",
                                    [UserRole.Admin]: "#f55b5b"
                                }[resolvedProfile.role]
                            }}
                        >
                            {resolvedProfile.username}
                        </div>
                        {resolvedProfile.role !== UserRole.User && <div>-</div>}
                        {resolvedProfile.role !== UserRole.User && (
                            <div>
                                {
                                    {
                                        [UserRole.User]: null,
                                        [UserRole.RESERVED_1]: null,
                                        [UserRole.RESERVED_2]: null,
                                        [UserRole.RESERVED_3]: null,
                                        [UserRole.Academy]:
                                            t("академия модерации"),
                                        [UserRole.Moderator]: t("модератор"),
                                        [UserRole.Admin]: t("администратор")
                                    }[resolvedProfile.role]
                                }
                            </div>
                        )}
                    </div>
                </div>
                {resolvedProfile.tag && <div>#{resolvedProfile.tag}</div>}
            </div>

            <hr className={styles.separator} />
            <div className={styles.block}>
                {[
                    ["ID", resolvedProfile.id],
                    [
                        t("Дата регистрации"),
                        `${new Date(
                            Snowflake.decode(resolvedProfile.id).timestamp
                        ).toLocaleString(dateLocale, {
                            day: "numeric",
                            month: "long",
                            year: "numeric"
                        })} ${new Date(
                            Snowflake.decode(resolvedProfile.id).timestamp
                        ).toLocaleString(dateLocale, {
                            hour: "2-digit",
                            minute: "2-digit"
                        })}`
                    ]
                ].map(([name, value], index) => (
                    <div className={styles.parameter} key={index}>
                        <div>{name}</div>
                        <div
                            onClick={
                                !index
                                    ? () =>
                                          navigator.clipboard.writeText(
                                              resolvedProfile.id
                                          )
                                    : undefined
                            }
                            style={!index ? { cursor: "pointer" } : undefined}
                        >
                            {value}
                        </div>
                    </div>
                ))}
            </div>

            {resolvedProfile?.banned && (
                <>
                    <hr className={styles.separator} />
                    <div className={styles.block}>
                        {[
                            [
                                t("Блокировка"),
                                banned
                                    ? banned.until
                                        ? `${t("до")} ${new Date(
                                              banned.until
                                          ).toLocaleString(dateLocale, {
                                              day: "numeric",
                                              month: "long",
                                              year: "numeric"
                                          })} ${new Date(
                                              banned.until
                                          ).toLocaleString(dateLocale, {
                                              hour: "2-digit",
                                              minute: "2-digit"
                                          })}`
                                        : t("навсегда")
                                    : "..."
                            ],
                            [
                                t("Причина"),
                                banned
                                    ? banned.reason
                                        ? banned.reason
                                        : t("Не указана")
                                    : "..."
                            ]
                        ].map(([name, value]) => (
                            <div className={styles.parameter}>
                                <div>{name}</div>
                                <div>{value}</div>
                            </div>
                        ))}
                    </div>
                </>
            )}

            {Object.keys(resolvedProfile.connections).length !== 0 && (
                <>
                    <hr className={styles.separator} />
                    <div className={styles.block}>
                        {resolvedProfile.connections.discord && (
                            <div className={styles.parameter}>
                                <div>Discord</div>
                                <div
                                    onClick={() =>
                                        navigator.clipboard.writeText(
                                            resolvedProfile.connections.discord!
                                                .id
                                        )
                                    }
                                    style={{ cursor: "pointer" }}
                                >
                                    {
                                        resolvedProfile.connections.discord!
                                            .username
                                    }
                                </div>
                            </div>
                        )}
                    </div>
                </>
            )}

            {(user?.id === resolvedProfile.id ||
                (user &&
                    user.id !== resolvedProfile.id &&
                    user.role >= UserRole.Moderator &&
                    user.role > resolvedProfile.role)) && (
                <>
                    <hr className={styles.separator} />
                    <div className={styles.block}>
                        {user?.id === resolvedProfile.id && (
                            <Button
                                type="danger"
                                onClick={() =>
                                    open(
                                        "Выход из аккаунта",
                                        <ConfirmDialog
                                            message="Вы точно хотите выйти из аккаунта?"
                                            confirmLabel="Выйти"
                                            onConfirm={() =>
                                                navigate("/logout")
                                            }
                                        />
                                    )
                                }
                            >
                                {t("Выйти из аккаунта")}
                            </Button>
                        )}
                        {user &&
                            !resolvedProfile.banned &&
                            user.id !== resolvedProfile.id &&
                            user.role >= UserRole.Moderator &&
                            user.role > resolvedProfile.role && (
                                <Button
                                    onClick={() =>
                                        open(
                                            "Блокировка пользователя",
                                            <BanForm
                                                userId={resolvedProfile.id}
                                            />
                                        )
                                    }
                                    type="danger"
                                >
                                    {t("Забанить")}
                                </Button>
                            )}
                        {user &&
                            resolvedProfile.banned &&
                            user.id !== resolvedProfile.id &&
                            user.role >= UserRole.Moderator &&
                            user.role > resolvedProfile.role && (
                                <Button
                                    onClick={() => {
                                        AppFetch.unbanUser(resolvedProfile.id);
                                        close();
                                    }}
                                    type="primary"
                                >
                                    {t("Разбанить")}
                                </Button>
                            )}
                    </div>
                </>
            )}
        </div>
    );
}
