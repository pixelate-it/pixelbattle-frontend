import { useState } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { Button } from "@components";
import { useTranslation } from "@hooks";
import { useNotificationsStore, useProfileStore } from "@stores";
import { AppFetch } from "@classes";
import { dateLocale } from "@utils";
import { TagJoinMode, type Tag } from "@interfaces";
import { config } from "@config";
import styles from "./index.module.css";

interface OverviewProps {
    tag: Tag;
    isOwner: boolean;
    onChange: () => void | Promise<void>;
}

export function Overview({ tag, isOwner, onChange }: OverviewProps) {
    const { t, locale } = useTranslation();
    const [busy, setBusy] = useState(false);

    const viewer = useProfileStore((state) => state.user);
    const refreshProfile = useProfileStore((state) => state.fetch);
    const setTag = useProfileStore((state) => state.setTag);
    const notify = useNotificationsStore((state) => state.addNotification);
    const { route: navigate } = useLocation();

    /* Membership lives on the user, so the viewer's own profile is the truth.
     * Compared by id: names are mutable, ids are not. */
    const isMember = viewer?.tag?.id === tag.id;
    const isRequest = tag.joinMode === TagJoinMode.Request;
    const owner = tag.ownerUser;

    const act = async <T,>(
        run: () => Promise<T>,
        done: string,
        /* Applied before anything else is awaited, so the chip, the sidebar
         * footer and the standings highlight all move on the same tick as the
         * toast rather than a round trip later. */
        apply?: (result: T) => void,
    ) => {
        setBusy(true);

        try {
            const result = await run();

            apply?.(result);
            notify({ title: t("common.tags"), message: done, type: "success" });

            // Reconciliation, not the update - deliberately not awaited.
            void refreshProfile();
            await onChange();
        } catch {
            // AppFetch already surfaced the server's message as a toast.
        } finally {
            setBusy(false);
        }
    };

    const join = () =>
        act(
            () => AppFetch.joinTag(tag.id),
            isRequest ? t("tags.request_sent") : t("tags.you_joined_the_tag"),
            /* A request-mode tag answers `joined: false`. A queued request is
             * not a membership, and claiming one would show a tag that the
             * next refetch takes straight back off them. */
            ({ joined }) => {
                if (joined)
                    setTag({
                        id: tag.id,
                        name: tag.name,
                        color: tag.color ?? null,
                    });
            },
        );

    /* Withdrawing an application that has not been answered yet. Nothing local
     * to apply - a pending request was never a membership, so there is nothing
     * on the viewer's profile to take back off. */
    const cancel = () =>
        act(() => AppFetch.cancelTagRequest(tag.id), t("tags.request_withdrawn"));

    const leave = () =>
        act(
            () => AppFetch.leaveTag(tag.id),
            t("tags.you_left_the_tag"),
            () => setTag(null),
        );

    return (
        <div className={styles.wrapper}>
            {owner && (
                /* Navigate only - Home's route effect swaps this modal for the
                   profile one. Closing first would fire the close-subscriber,
                   which bounces to "/" before the new route lands. */
                <button
                    type="button"
                    className={styles.owner}
                    onClick={() => navigate(`/users/${owner.id}`)}
                >
                    {owner.avatar ? (
                        <img
                            className={styles.avatar}
                            src={
                                new URL(
                                    `/avatars/${owner.avatar.slice(0, 2)}/${owner.avatar}.png`,
                                    config.url.api,
                                ).href
                            }
                            alt={owner.username}
                        />
                    ) : (
                        /* Initial rather than a generic silhouette - it still
                           distinguishes one owner from another at a glance. */
                        <span className={styles.placeholder}>
                            {owner.username.slice(0, 1).toUpperCase()}
                        </span>
                    )}

                    <span className={styles.ownerText}>
                        <span className={styles.ownerLabel}>
                            {t("tags.owner")}
                        </span>
                        <span
                            className={styles.ownerName}
                            style={{ "--color": config.roleColors[owner.role] }}
                        >
                            {owner.username}
                        </span>
                    </span>
                </button>
            )}

            <dl className={styles.facts}>
                <div className={styles.fact}>
                    <dt>{t("tags.members_2")}</dt>
                    <dd>{tag.memberCount.toLocaleString()}</dd>
                </div>

                <div className={styles.fact}>
                    <dt>{t("tags.joining")}</dt>
                    <dd>{isRequest ? t("tags.by_request") : t("tags.open")}</dd>
                </div>

                <div className={styles.fact}>
                    <dt>{t("tags.created")}</dt>
                    <dd>
                        <time dateTime={new Date(tag.createdAt).toISOString()}>
                            {new Date(tag.createdAt).toLocaleString(
                                dateLocale(locale),
                                {
                                    day: "numeric",
                                    month: "long",
                                    year: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                },
                            )}
                        </time>
                    </dd>
                </div>
            </dl>

            <div className={styles.actions}>
                {isMember ? (
                    isOwner ? (
                        /* The owner cannot simply leave - the server refuses,
                           because it would strand the tag with nobody able to
                           administer it. Say so instead of offering a button
                           that can only fail. */
                        <p className={styles.hint}>
                            {t(
                                "tags.transfer_the_tag_to_another_member_or_disband_it_t",
                            )}
                        </p>
                    ) : (
                        <Button type="danger" onClick={leave} disabled={busy}>
                            {t("tags.leave_tag")}
                        </Button>
                    )
                ) : viewer ? (
                    /* An application already filed turns the button into the
                       way out of it. Left as "tags.request_to_join" it was a button
                       that could only be pressed once - a second press came
                       back as "you already have a pending request", which is
                       the server explaining a state the screen had not shown -
                       and there was no way at all to take one back. */
                    tag.requested ? (
                        <Button type="danger" onClick={cancel} disabled={busy}>
                            {t("tags.cancel_request")}
                        </Button>
                    ) : (
                        <Button onClick={join} disabled={busy}>
                            {isRequest ? t("tags.request_to_join") : t("tags.join")}
                        </Button>
                    )
                ) : (
                    <p className={styles.hint}>
                        {t("tags.sign_in_to_join_a_tag")}
                    </p>
                )}
            </div>
        </div>
    );
}
