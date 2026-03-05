import { useState, useEffect } from "preact/hooks";
import { Button, Parameter } from "@components";
import { useProfileStore } from "@stores";
import { UserRole, type ProfileInfo } from "@interfaces";
import styles from "./index.module.css";
import { AppFetch } from "@classes";

interface ProfileViewProps {
    profile: ProfileInfo | Promise<ProfileInfo | null>;
}

export function ProfileView({ profile }: ProfileViewProps) {
    const [resolvedProfile, setResolvedProfile] = useState<ProfileInfo | null>(
        profile instanceof Promise ? null : profile
    );
    const [loading, setLoading] = useState(profile instanceof Promise);
    const { user } = useProfileStore();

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

    const params = {
        Никнейм: resolvedProfile.username,
        ID: resolvedProfile.id,
        Тег: resolvedProfile.tag,
        Статус: resolvedProfile.banned
            ? `Забанен по причине "${resolvedProfile.banned.reason ?? "Не указано"}"`
            : null,
        Роль: {
            [UserRole.User]: null,
            [UserRole.RESERVED_1]: null,
            [UserRole.RESERVED_2]: null,
            [UserRole.RESERVED_3]: null,
            [UserRole.Academy]: "Академия модерации",
            [UserRole.Moderator]: "Модератор",
            [UserRole.Admin]: "Админ"
        }[resolvedProfile.role]
    };

    return (
        <div className={styles.wrapper}>
            <div className={styles.params}>
                {Object.entries(params).map(([label, value]) =>
                    value ? (
                        <Parameter key={label} value={value} label={label} />
                    ) : null
                )}
            </div>

            {/*user &&
                user.id !== resolvedProfile.id &&
                user.role >= UserRole.Moderator &&
                user.role > resolvedProfile.role && (
                    <Button
                        onClick={() => {
                            //AppFetch.banUser(resolvedProfile.id, 'gaaaaaaaaaay')
                        }}
                        type="primary"
                    >
                        Забанить
                    </Button>
                )*/}

            {user?.id === resolvedProfile.id && (
                <Button href="/logout" type="danger">
                    Выйти из аккаунта
                </Button>
            )}
        </div>
    );
}
