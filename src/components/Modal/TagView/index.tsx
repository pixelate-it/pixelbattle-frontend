import { useEffect, useState } from "preact/hooks";
import { useDocumentTitle, useTranslation } from "@hooks";
import { useProfileStore } from "@stores";
import { AppFetch } from "@classes";
import { TagJoinMode, type ErrorResponse, type Tag } from "@interfaces";
import { tagColor } from "@utils";
import { Overview } from "./Overview";
import { Members } from "./Members";
import { Requests } from "./Requests";
import { Settings } from "./Settings";
import { canManageTag } from "./permissions";
import styles from "./index.module.css";

interface TagViewProps {
    tag: Tag | Promise<Tag | null>;
}

type TabId = "overview" | "members" | "requests" | "settings";

export function TagView({ tag }: TagViewProps) {
    const [resolved, setResolved] = useState<Tag | null>(
        tag instanceof Promise ? null : tag,
    );
    const [loading, setLoading] = useState(tag instanceof Promise);
    const [tab, setTab] = useState<TabId>("overview");
    /* Set only when the fetch failed specifically because the tag was
     * dissolved (the backend's TagDisbandedError) - distinct from every other
     * reason resolved can stay null, which all read as a generic failure. */
    const [disbanded, setDisbanded] = useState(false);

    const { t } = useTranslation();
    const viewer = useProfileStore((state) => state.user);

    /* Called before the early returns below, so the hook order stays stable
     * across the loading, error and loaded renders. */
    useDocumentTitle(resolved ? `#${resolved.name}` : null);

    useEffect(() => {
        if (!(tag instanceof Promise)) return;

        /* Same instance across a tag-to-tag navigation, so the previous
         * tag's request can still resolve after this one - see ProfileView. */
        let live = true;
        setLoading(true);
        setDisbanded(false);

        tag.then((res) => {
            if (live) setResolved(res);
        })
            .catch((error: ErrorResponse) => {
                if (!live) return;
                setResolved(null);
                setDisbanded(error?.code === "TagDisbanded");
            })
            .finally(() => {
                if (live) setLoading(false);
            });

        return () => {
            live = false;
        };
    }, [tag]);

    /** Re-reads the tag after a mutation so counts and mode stay honest. */
    const refresh = async () => {
        if (!resolved) return;

        try {
            setResolved(await AppFetch.tag(resolved.id));
        } catch {
            // Disbanded from under us; the modal closes on its own path.
        }
    };

    if (loading) return <div className={styles.state}>{t("common.loading")}</div>;

    if (!resolved) {
        return (
            <div className={styles.state}>
                {disbanded
                    ? t("common.tag_disbanded")
                    : t("tags.couldnt_load_this_tag")}
            </div>
        );
    }

    const isOwner = viewer?.id === resolved.owner;
    // A moderator managing someone else's tag over a rules violation - see
    // permissions.ts. Never true for the requests queue or a transfer, which
    // stay isOwner-gated below - those are membership control, not a fix.
    const canManage = canManageTag(viewer, resolved);

    const tabs: { id: TabId; label: string; badge?: number }[] = [
        { id: "overview", label: t("tags.overview") },
        { id: "members", label: t("tags.members"), badge: resolved.memberCount },
        /* Owner-only, and the queue only exists at all when joining needs
         * approving - a free-join tag can never have a pending request, so an
         * empty tab would just be a dead end. */
        ...(isOwner && resolved.joinMode === TagJoinMode.Request
            ? [
                  {
                      id: "requests" as TabId,
                      label: t("tags.requests"),
                      badge: resolved.pendingRequests,
                  },
              ]
            : []),
        ...(canManage
            ? [{ id: "settings" as TabId, label: t("common.settings") }]
            : []),
    ];

    /* Switching to free-join removes the Заявки tab underneath whoever is
     * standing on it - fall back rather than render an empty panel. */
    const active = tabs.some((item) => item.id === tab) ? tab : "overview";

    return (
        <div className={styles.wrapper}>
            <div className={styles.header}>
                <h2
                    className={styles.name}
                    style={{ "--tag-color": tagColor(resolved.color) }}
                >
                    {resolved.name}
                </h2>
            </div>

            <nav className={styles.tabs}>
                {tabs.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        className={`${styles.tab} ${
                            active === item.id ? styles.active : ""
                        }`}
                        onClick={() => setTab(item.id)}
                    >
                        {item.label}
                        {item.badge ? (
                            <span className={styles.badge}>{item.badge}</span>
                        ) : null}
                    </button>
                ))}
            </nav>

            <div className={styles.panel}>
                {active === "overview" && (
                    <Overview
                        tag={resolved}
                        isOwner={isOwner}
                        onChange={refresh}
                    />
                )}
                {active === "members" && (
                    <Members
                        tag={resolved}
                        isOwner={isOwner}
                        onChange={refresh}
                    />
                )}
                {active === "requests" && isOwner && (
                    <Requests tag={resolved} onChange={refresh} />
                )}
                {active === "settings" && canManage && (
                    <Settings tag={resolved} onChange={refresh} />
                )}
            </div>
        </div>
    );
}
