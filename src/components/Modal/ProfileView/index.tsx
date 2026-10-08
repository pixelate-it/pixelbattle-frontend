import { useState, useEffect } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { BanForm, Button, ConfirmDialog, Icon } from "@components";
import { useProfileStore, useModalStore } from "@stores";
import { UserRole, type Ban, type ProfileInfo } from "@interfaces";
import { useDocumentTitle, useTranslation } from "@hooks";
import { AppFetch } from "@classes";
import { copyText, dateLocale, tagColor } from "@utils";
import { Snowflake } from "@shared";
import { Avatar } from "./Avatar";
import { Badges } from "./Badges";
import { Stats } from "./Stats";
import { UsernameEditor } from "./UsernameEditor";
import { RoleEditor } from "./RoleEditor";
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
    const dateLocaleStr = dateLocale(locale);

    // Before the early returns, so the hook order is the same every render.
    useDocumentTitle(resolvedProfile?.username ?? null);

    useEffect(() => {
        if (!(profile instanceof Promise)) return;

        /* Navigating from one profile to another reuses this instance - Home
         * closes and reopens the modal in the same render - so the previous
         * profile's request is still out when this one starts. Whichever
         * resolved last used to win, which showed one player under another's
         * URL and pointed Ban, the role editor and rename at the wrong one. */
        let live = true;
        setLoading(true);

        profile
            .then((res) => {
                if (live) setResolvedProfile(res);
            })
            // A rejected fetch (the id was never valid, or the request
            // failed outright) reads the same as one that resolved to
            // null - "failed to load" - rather than an unhandled
            // rejection nobody sees on top of a modal stuck loading.
            .catch(() => {
                if (live) setResolvedProfile(null);
            })
            .finally(() => {
                if (live) setLoading(false);
            });

        return () => {
            live = false;
        };
    }, [profile]);

    /* GET /bans/:id refuses anyone but the banned player themselves or an
     * Academy+ moderator (backend's own bans/routes/get.route.ts) - on
     * purpose, a ban's reason and duration aren't public. Guarded the same
     * way here so an ordinary player looking at someone else's banned
     * profile never makes a request that can only 403: AppFetch's generic
     * error handling raises a "Недостаточно прав" toast for *any* failed
     * request regardless of whether the caller catches the rejection
     * afterwards, so the request itself has to not happen. */
    const canViewBanDetails =
        !!user &&
        !!resolvedProfile &&
        (user.id === resolvedProfile.id || user.role >= UserRole.Academy);

    useEffect(() => {
        if (!resolvedProfile?.banned || !canViewBanDetails) return;

        AppFetch.checkBan(resolvedProfile.banned)
            .then(setBanned)
            .catch(() => setBanned(null));
    }, [resolvedProfile?.banned, canViewBanDetails]);

    if (loading) {
        return <div className={styles.wrapper}>{t("common.loading")}</div>;
    }

    if (!resolvedProfile) {
        return (
            <div className={styles.wrapper}>
                {t("profile.failed_to_load_profile")}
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
                            {!renaming && (
                                <RoleEditor
                                    profile={resolvedProfile}
                                    onUpdated={setResolvedProfile}
                                />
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
                                    "--tag-color": tagColor(
                                        resolvedProfile.tag.color,
                                    ),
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
                        t("profile.registration_date"),
                        `${new Date(
                            Snowflake.decode(resolvedProfile.id).timestamp,
                        ).toLocaleString(dateLocaleStr, {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                        })} ${new Date(
                            Snowflake.decode(resolvedProfile.id).timestamp,
                        ).toLocaleString(dateLocaleStr, {
                            hour: "2-digit",
                            minute: "2-digit",
                        })}`,
                    ],
                ].map(([name, value], index) => (
                    <div className={styles.parameter} key={index}>
                        <div>{name}</div>
                        {!index ? (
                            <div
                                className={styles.copyable}
                                onClick={() =>
                                    copyText(
                                        resolvedProfile.id,
                                        t("profile.copied"),
                                        t(
                                            "profile.user_id_copied_to_clipboard",
                                        ),
                                    )
                                }
                            >
                                <Icon icon="clipboard" size={12} />
                                {value}
                            </div>
                        ) : (
                            <div>{value}</div>
                        )}
                    </div>
                ))}
            </div>

            <hr className={styles.separator} />
            <div className={styles.block}>
                <Stats userId={resolvedProfile.id} />
            </div>

            {resolvedProfile?.banned && canViewBanDetails && (
                <>
                    <hr className={styles.separator} />
                    <div className={styles.block}>
                        {[
                            [
                                t("profile.ban"),
                                banned
                                    ? banned.until
                                        ? `${t("common.until")} ${new Date(
                                              banned.until,
                                          ).toLocaleString(dateLocaleStr, {
                                              day: "numeric",
                                              month: "long",
                                              year: "numeric",
                                          })} ${new Date(
                                              banned.until,
                                          ).toLocaleString(dateLocaleStr, {
                                              hour: "2-digit",
                                              minute: "2-digit",
                                          })}`
                                        : t("profile.forever")
                                    : "...",
                            ],
                            [
                                t("modal.reason"),
                                banned
                                    ? banned.reason
                                        ? banned.reason
                                        : t("profile.not_specified")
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
                                    className={styles.copyable}
                                    onClick={() =>
                                        copyText(
                                            resolvedProfile.connections.discord!
                                                .id,
                                            t("profile.copied"),
                                            t(
                                                "profile.discord_id_copied_to_clipboard",
                                            ),
                                        )
                                    }
                                >
                                    <Icon icon="clipboard" size={12} />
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
                                        "profile.log_out",
                                        <ConfirmDialog
                                            message="profile.are_you_sure_you_want_to_log_out"
                                            confirmLabel="profile.log_out_2"
                                            onConfirm={() =>
                                                navigate("/logout")
                                            }
                                        />,
                                    )
                                }
                            >
                                {t("profile.log_out_3")}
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
                                            "profile.ban_user",
                                            <BanForm
                                                userId={resolvedProfile.id}
                                            />,
                                        )
                                    }
                                    type="danger"
                                >
                                    {t("modal.ban")}
                                </Button>
                            )}
                        {/* Rolling pixels back lives inside the ban form
                            rather than beside it - the two are one decision in
                            practice, and a second destructive button here read
                            as a separate, unrelated thing to try. Once the
                            player is banned, though, the form is the only way
                            to finish a rollback that failed after its ban went
                            through, so it opens here in rollback-only mode. */}
                        {user &&
                            resolvedProfile.banned &&
                            user.id !== resolvedProfile.id &&
                            user.role >= UserRole.Moderator &&
                            user.role > resolvedProfile.role && (
                                <Button
                                    onClick={() =>
                                        open(
                                            "ban.roll_back_their_pixels",
                                            <BanForm
                                                userId={resolvedProfile.id}
                                                alreadyBanned
                                            />,
                                        )
                                    }
                                    type="danger"
                                >
                                    {t("ban.roll_back_their_pixels")}
                                </Button>
                            )}
                        {user &&
                            resolvedProfile.banned &&
                            user.id !== resolvedProfile.id &&
                            user.role >= UserRole.Moderator &&
                            user.role > resolvedProfile.role && (
                                <Button
                                    onClick={() => {
                                        /* A refusal - BanChanged when a newer
                                         * ban replaced this one mid-request -
                                         * is already a toast from AppFetch;
                                         * caught so it is not also an
                                         * unhandled rejection. */
                                        AppFetch.unbanUser(
                                            resolvedProfile.id,
                                        ).catch(() => {});
                                        close();
                                    }}
                                    type="primary"
                                >
                                    {t("profile.unban")}
                                </Button>
                            )}
                    </div>
                </>
            )}
        </div>
    );
}
