import { useState, useEffect } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { BanForm, Button, ConfirmDialog, RollbackForm } from "@components";
import { useProfileStore, useModalStore } from "@stores";
import { UserRole, type Ban, type ProfileInfo } from "@interfaces";
import { useDocumentTitle, useTranslation } from "@hooks";
import { AppFetch } from "@classes";
import { Snowflake } from "@shared";
import { Avatar } from "./Avatar";
import { Badges } from "./Badges";
import { Stats } from "./Stats";
import { UsernameEditor } from "./UsernameEditor";
import styles from "./index.module.css";

interface ProfileViewProps {
    profile: ProfileInfo | Promise<ProfileInfo | null>;
}

export function ProfileView({ profile }: ProfileViewProps) {
    const [resolvedProfile, setResolvedProfile] = useState<ProfileInfo | null>(
        profile instanceof Promise ? null : profile,
    );
    const [banned, setBanned] = useState<Ban | null>(null);
    const [loading, setLoading] = useState(profile instanceof Promise);
    // The rename form takes the username's place in the header row; the role
    // suffix is hidden while it's open so it can't be left dangling after a
    // lone "-" on its own line.
    const [renaming, setRenaming] = useState(false);
    const { user } = useProfileStore();
    const { open, close } = useModalStore();
    const { route: navigate } = useLocation();
    const { t, locale } = useTranslation();
    const dateLocale = locale === "ru" ? "ru-RU" : "en-US";

    // Before the early returns, so the hook order is the same every render.
    useDocumentTitle(resolvedProfile?.username ?? null);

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
                    <Avatar
                        profile={resolvedProfile}
                        onUpdated={setResolvedProfile}
                    />
                    <div className={styles.identity}>
                        <div className={styles.business}>
                            <UsernameEditor
                                profile={resolvedProfile}
                                onUpdated={setResolvedProfile}
                                onEditingChange={setRenaming}
                            />
                            {!renaming &&
                                resolvedProfile.role !== UserRole.User && (
                                    <div>-</div>
                                )}
                            {!renaming &&
                                resolvedProfile.role !== UserRole.User && (
                                    <div>
                                        {
                                            {
                                                [UserRole.User]: null,
                                                [UserRole.RESERVED_1]: null,
                                                [UserRole.RESERVED_2]: null,
                                                [UserRole.RESERVED_3]: null,
                                                [UserRole.Academy]:
                                                    t("академия модерации"),
                                                [UserRole.Moderator]:
                                                    t("модератор"),
                                                [UserRole.Admin]:
                                                    t("администратор"),
                                            }[resolvedProfile.role]
                                        }
                                    </div>
                                )}
                        </div>

                        {/* Sits under the nickname rather than beside the
                            badges: it reads as part of who they are, and the
                            header column already has the width for it. */}
                        {resolvedProfile.tag && (
                            <button
                                type="button"
                                className={styles.tag}
                                style={{
                                    "--tag-color": resolvedProfile.tag.colour,
                                }}
                                onClick={() =>
                                    navigate(`/tags/${resolvedProfile.tag!.id}`)
                                }
                            >
                                {resolvedProfile.tag.name}
                            </button>
                        )}
                    </div>
                </div>
                <Badges badges={resolvedProfile.badges} />
            </div>

            <hr className={styles.separator} />
            <div className={styles.block}>
                {[
                    ["ID", resolvedProfile.id],
                    [
                        t("Дата регистрации"),
                        `${new Date(
                            Snowflake.decode(resolvedProfile.id).timestamp,
                        ).toLocaleString(dateLocale, {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                        })} ${new Date(
                            Snowflake.decode(resolvedProfile.id).timestamp,
                        ).toLocaleString(dateLocale, {
                            hour: "2-digit",
                            minute: "2-digit",
                        })}`,
                    ],
                ].map(([name, value], index) => (
                    <div className={styles.parameter} key={index}>
                        <div>{name}</div>
                        <div
                            onClick={
                                !index
                                    ? () =>
                                          navigator.clipboard.writeText(
                                              resolvedProfile.id,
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

            <hr className={styles.separator} />
            <div className={styles.block}>
                <Stats userId={resolvedProfile.id} />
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
                                              banned.until,
                                          ).toLocaleString(dateLocale, {
                                              day: "numeric",
                                              month: "long",
                                              year: "numeric",
                                          })} ${new Date(
                                              banned.until,
                                          ).toLocaleString(dateLocale, {
                                              hour: "2-digit",
                                              minute: "2-digit",
                                          })}`
                                        : t("навсегда")
                                    : "...",
                            ],
                            [
                                t("Причина"),
                                banned
                                    ? banned.reason
                                        ? banned.reason
                                        : t("Не указана")
                                    : "...",
                            ],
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
                                                .id,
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
                                        />,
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
                                            />,
                                        )
                                    }
                                    type="danger"
                                >
                                    {t("Забанить")}
                                </Button>
                            )}
                        {/* Separate from the ban button, and offered whether
                            or not they are already banned: a ban stops the
                            next pixel, a rollback undoes the last few hours,
                            and either can be wanted without the other. */}
                        {user &&
                            user.id !== resolvedProfile.id &&
                            user.role >= UserRole.Moderator &&
                            user.role > resolvedProfile.role && (
                                <Button
                                    onClick={() =>
                                        open(
                                            "Откат пикселей",
                                            <RollbackForm
                                                userId={resolvedProfile.id}
                                                banned={Boolean(
                                                    resolvedProfile.banned,
                                                )}
                                            />,
                                        )
                                    }
                                    type="danger"
                                >
                                    {t("Откатить пиксели")}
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
