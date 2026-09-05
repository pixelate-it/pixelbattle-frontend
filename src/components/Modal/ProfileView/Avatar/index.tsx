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
        openConfirm(isSelf ? "profile.removing_the_avatar" : "profile.removing_a_players_avatar", {
            message: isSelf
                ? "profile.remove_the_avatar_getting_it_back_means_selecting"
                : "profile.remove_name_s_avatar",
            values: { name: profile.username },
            confirmLabel: "profile.remove",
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
                title: "profile.avatar_removed",
                message: isSelf
                    ? "profile.you_can_pick_a_new_one_from_the_canvas"
                    : "profile.the_players_avatar_has_been_reset",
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
                            ? t("profile.remove_avatar")
                            : t("profile.remove_this_players_avatar")
                    }
                    aria-label={t("profile.remove_avatar")}
                >
                    <Icon icon="plus" size={10} />
                </button>
            )}
        </div>
    );
}
