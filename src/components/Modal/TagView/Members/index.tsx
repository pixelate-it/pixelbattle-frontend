import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { useTranslation } from "@hooks";
import { useModalStore, useNotificationsStore } from "@stores";
import { AppFetch } from "@classes";
import { ConfirmDialog } from "@components";
import { config } from "@config";
import type { Tag, TagMember } from "@interfaces";
import styles from "./index.module.css";

interface MembersProps {
    tag: Tag;
    isOwner: boolean;
    onChange: () => void | Promise<void>;
}

export function Members({ tag, isOwner, onChange }: MembersProps) {
    const { t } = useTranslation();
    const [members, setMembers] = useState<TagMember[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const notify = useNotificationsStore((state) => state.addNotification);
    const openModal = useModalStore((state) => state.open);
    const { route: navigate } = useLocation();

    const load = () =>
        AppFetch.allTagMembers(tag.id)
            .then(setMembers)
            .catch(() => setMembers([]));

    useEffect(() => {
        void load();
    }, [tag.id]);

    const kick = async (member: TagMember) => {
        setBusy(member.id);

        try {
            await AppFetch.kickTagMember(tag.id, member.id);
            notify({
                title: t("common.tags"),
                message: t("tags.name_was_kicked", { name: member.username }),
                type: "success",
            });
            await load();
            await onChange();
        } catch {
            // AppFetch already toasted the server's reason.
        } finally {
            setBusy(null);
        }
    };

    const transfer = async (member: TagMember) => {
        setBusy(member.id);

        try {
            await AppFetch.transferTag(tag.id, member.id);
            notify({
                title: t("common.tags"),
                message: t("tags.name_is_now_the_owner", {
                    name: member.username,
                }),
                type: "success",
            });
            await load();
            await onChange();
        } catch {
            // AppFetch already toasted the server's reason.
        } finally {
            setBusy(null);
        }
    };

    /* Confirmed, unlike a kick: this is the one action here the person doing it
       cannot undo - only the new owner can hand it back. */
    const confirmTransfer = (member: TagMember) =>
        openModal(
            t("tags.transfer_tag"),
            <ConfirmDialog
                message="tags.name_becomes_the_tags_owner_and_you_become_an_ordi"
                values={{ name: member.username }}
                confirmLabel="tags.transfer"
                onConfirm={() => void transfer(member)}
            />,
        );

    if (!members) return <p className={styles.state}>{t("common.loading")}</p>;

    if (members.length === 0) {
        return <p className={styles.state}>{t("tags.nobody_here_yet")}</p>;
    }

    return (
        <ul className={styles.list}>
            {members.map((member) => (
                <li key={member.id} className={styles.row}>
                    {/* Navigate only; Home's route effect swaps the modal for
                        the profile one. See the note in TagView/Overview. */}
                    <button
                        type="button"
                        className={styles.name}
                        style={{ "--color": config.roleColors[member.role] }}
                        onClick={() => navigate(`/users/${member.id}`)}
                    >
                        {member.username}
                    </button>

                    {member.id === tag.owner ? (
                        <span className={styles.owner}>{t("tags.owner")}</span>
                    ) : isOwner ? (
                        /* Both owner actions live on the row rather than in
                           Settings: this is where the people are, and handing
                           the tag over means picking one of them. */
                        <span className={styles.actions}>
                            <button
                                type="button"
                                className={styles.transfer}
                                disabled={busy === member.id}
                                onClick={() => confirmTransfer(member)}
                            >
                                {t("tags.transfer")}
                            </button>
                            <button
                                type="button"
                                className={styles.kick}
                                disabled={busy === member.id}
                                onClick={() => void kick(member)}
                            >
                                {t("tags.kick")}
                            </button>
                        </span>
                    ) : null}
                </li>
            ))}
        </ul>
    );
}
