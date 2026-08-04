import { useState } from "preact/hooks";
import { AppFetch } from "@classes";
import { Icon, openConfirm } from "@components";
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

    /* Cheap to undo in principle - avatars are content-addressed crops of the
     * canvas, so re-cropping the same region gives the same file back - but
     * only for as long as that region still looks like that, on a canvas
     * anybody may paint over, and only if the owner remembers where it was.
     * The button is also a small × sitting on the picture itself, which is
     * exactly the shape of thing a thumb finds by accident.
     *
     * The confirmation replaces the profile modal rather than stacking on it -
     * there is one modal slot - so cancelling puts the profile back rather than
     * returning to it, which is why `back` exists. */
    const confirmRemove = () =>
        openConfirm(isSelf ? "Удаление аватара" : "Удаление аватара игрока", {
            message: isSelf
                ? "Удалить аватар? Чтобы вернуть его, придётся снова выделить тот же участок холста — а он к тому времени может выглядеть иначе."
                : "Удалить аватар игрока {{name}}?",
            values: { name: profile.username },
            confirmLabel: "Удалить",
            onConfirm: () => void remove(),
        });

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
                    onClick={confirmRemove}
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
