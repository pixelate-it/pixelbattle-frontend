import { useState, useEffect } from "preact/hooks";
import { BanForm, Button } from "@components";
import { useProfileStore, useModalStore } from "@stores";
import { UserRole, type ProfileInfo } from "@interfaces";
import { AppFetch } from "@classes";
import { Snowflake } from "@shared";
import styles from "./index.module.css";

interface ProfileViewProps {
    profile: ProfileInfo | Promise<ProfileInfo | null>;
}

export function ProfileView({ profile }: ProfileViewProps) {
    const [resolvedProfile, setResolvedProfile] = useState<ProfileInfo | null>(
        profile instanceof Promise ? null : profile
    );
    const [loading, setLoading] = useState(profile instanceof Promise);
    const { user } = useProfileStore();
    const { open, close } = useModalStore();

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

    if (loading) {
        return <div className={styles.wrapper}>Загрузка...</div>;
    }

    if (!resolvedProfile) {
        return (
            <div className={styles.wrapper}>Не удалось загрузить профиль</div>
        );
    }

    return (
        <div className={styles.wrapper}>
            <div className={styles.block}>
                <div className={styles.business}>
                    <div>{resolvedProfile.username}</div>
                    {resolvedProfile.role !== UserRole.User && <div>-</div>}
                    {resolvedProfile.role !== UserRole.User && (
                        <div>
                            {
                                {
                                    [UserRole.User]: null,
                                    [UserRole.RESERVED_1]: null,
                                    [UserRole.RESERVED_2]: null,
                                    [UserRole.RESERVED_3]: null,
                                    [UserRole.Academy]: "академия модерации",
                                    [UserRole.Moderator]: "модератор",
                                    [UserRole.Admin]: "администратор"
                                }[resolvedProfile.role]
                            }
                        </div>
                    )}
                </div>
                {resolvedProfile.tag && <div>#{resolvedProfile.tag}</div>}
            </div>

            <hr className={styles.separator} />
            <div className={styles.block}>
                <div className={styles.parameter}>
                    <div>ID</div>
                    <div
                        onClick={() =>
                            navigator.clipboard.writeText(resolvedProfile.id)
                        }
                        style={{ cursor: "pointer" }}
                    >
                        {resolvedProfile.id}
                    </div>
                </div>
                <div className={styles.parameter}>
                    <div>Дата регистрации</div>
                    <div>
                        {new Date(
                            Snowflake.decode(resolvedProfile.id).timestamp
                        ).toLocaleString("ru-RU", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit"
                        })}
                    </div>
                </div>
                <div className={styles.parameter}>
                    <div>Карма</div>
                    <div>{resolvedProfile.karma}</div>
                </div>
            </div>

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
                            <Button href="/logout" type="danger">
                                Выйти из аккаунта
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
                                    Забанить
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
                                    Разбанить
                                </Button>
                            )}
                    </div>
                </>
            )}
        </div>
    );
}
