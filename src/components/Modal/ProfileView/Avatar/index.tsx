import { useState } from "preact/hooks";
import { AppFetch } from "@classes";
import { Icon } from "@components";
import { useNotificationsStore, useProfileStore } from "@stores";
import type { ProfileInfo } from "@interfaces";
import { useTranslation } from "@hooks";
import { config } from "@config";
import { canEditProfile } from "../permissions";
import styles from "./index.module.css";

interface AvatarProps {
    profile: ProfileInfo;
    onUpdated: (profile: ProfileInfo) => void;
}

export function Avatar({ profile, onUpdated }: AvatarProps) {
    const viewer = useProfileStore((state) => state.user);
    const notify = useNotificationsStore((state) => state.addNotification);
    const { t } = useTranslation();
    const [pending, setPending] = useState(false);

    if (!profile.avatar) return null;

    const isSelf = viewer?.id === profile.id;
    const removable = canEditProfile(viewer, profile);

    /* Avatars are content-addressed crops of the canvas, so clearing one is
     * cheap to undo (re-crop) - no confirmation step, which would also mean
     * replacing the profile modal with a dialog and losing this view. The file
     * itself is collected by AvatarService's hourly sweep once nothing
     * references it. */
    const remove = async () => {
        setPending(true);

        try {
            const updated = isSelf
                ? await AppFetch.patchProfile({ avatar: null })
                : await AppFetch.patchUser(profile.id, { avatar: null });

            onUpdated(updated);
            if (isSelf) useProfileStore.setState({ user: updated });

            notify({
                type: "success",
                title: "Аватар удалён",
                message: isSelf
                    ? "Вы можете выбрать новый на холсте"
                    : "Аватар игрока сброшен",
            });
        } catch {
            /* already surfaced by AppFetch.processError */
        } finally {
            setPending(false);
        }
    };

    return (
        <div className={styles.wrapper}>
            <img
                className={styles.avatar}
                src={
                    new URL(
                        `/avatars/${profile.avatar.slice(0, 2)}/${profile.avatar}.png`,
                        config.url.api,
                    ).href
                }
                alt={profile.username}
            />

            {removable && (
                <button
                    className={styles.remove}
                    onClick={remove}
                    disabled={pending}
                    title={
                        isSelf
                            ? t("Удалить аватар")
                            : t("Удалить аватар игрока")
                    }
                    aria-label={t("Удалить аватар")}
                >
                    <Icon icon="plus" size={10} />
                </button>
            )}
        </div>
    );
}
