import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { debounce } from "es-toolkit";
import { TextField, WindowBox } from "@components";
import { useTranslation } from "@hooks";
import { useInfoStore, useProfileStore, useTagsStore } from "@stores";
import { AppFetch } from "@classes";
import type { Tag } from "@interfaces";
import { isValidTagName, TAG_NAME_MAX_LENGTH, tagColor } from "@utils";
import { config } from "@config";
import { TagCreate } from "./TagCreate";
import styles from "./index.module.css";

interface TagsProps {
    opened?: boolean;
    onToggle?: (opened: boolean) => void;
}

export function Tags({ opened, onToggle }: TagsProps) {
    const { t } = useTranslation();
    const { route: navigate } = useLocation();

    const standings = useTagsStore((state) => state.standings);
    const error = useTagsStore((state) => state.error);
    const fetchStandings = useTagsStore((state) => state.fetchStandings);

    const viewer = useProfileStore((state) => state.user);
    const ownTag = viewer?.tag ?? null;

    const [query, setQuery] = useState("");
    const [results, setResults] = useState<Tag[] | null>(null);
    const [searching, setSearching] = useState(false);

    /* The term the request in flight was sent for - `debounce().cancel()` only
     * drops a call that has not fired yet, so without this a slower earlier
     * search lands last and leaves the list showing tags for a term the user
     * has already moved past. The same holds when the term stops being legal
     * and the branch below answers it locally. */
    const issuedFor = useRef<string | null>(null);

    const runSearch = useMemo(
        () =>
            debounce(async (term: string) => {
                issuedFor.current = term;
                setSearching(true);

                try {
                    const found = await AppFetch.searchTags(term);

                    if (issuedFor.current !== term) return;

                    setResults(found);
                } catch {
                    if (issuedFor.current !== term) return;

                    setResults([]);
                } finally {
                    if (issuedFor.current === term) setSearching(false);
                }
            }, 300),
        [],
    );

    useEffect(() => {
        /* An illegal term cannot match any tag name, so it is answered here as
         * "nothing found" rather than sent - the server would only 400 and the
         * user would get an error toast per keystroke. */
        if (!isValidTagName(query)) {
            runSearch.cancel();
            issuedFor.current = null;
            setSearching(false);
            // null means "not searching", so the standings come back.
            setResults(query.length ? [] : null);
            return;
        }

        void runSearch(query);

        return () => runSearch.cancel();
    }, [query, runSearch]);

    useEffect(() => {
        /* Only poll while the panel is actually open. The v4 version polled
         * unconditionally, which meant a full canvas scan every 30s on the
         * server for every visitor who never opened it. */
        if (!opened) return;

        void fetchStandings();

        const timer = setInterval(
            () => void fetchStandings(),
            config.time.update.tags,
        );

        return () => clearInterval(timer);
    }, [opened, fetchStandings]);

    const rows = standings?.tags ?? [];
    const total = standings?.pixels.used ?? 0;

    /* The footer exists so your own tag is always reachable. While a search is
     * showing it anyway - highlighted as yours, one row up - repeating it below
     * is just the same tag twice. */
    const ownTagInResults = Boolean(
        ownTag && results?.some((tag) => tag.id === ownTag.id),
    );

    return (
        <WindowBox title={t("common.tags")} onToggle={onToggle}>
            {/* Above the list rather than beside it: the column is narrow, and
                the search replaces what is under it rather than adding a
                second section to scroll past. */}
            <div className={styles.search}>
                <TextField
                    placeholder={t("tags.find_a_tag")}
                    value={query}
                    onInput={setQuery}
                    max={TAG_NAME_MAX_LENGTH}
                />
            </div>

            {results !== null ? (
                searching && results.length === 0 ? (
                    <p className={styles.empty}>{t("common.searching")}</p>
                ) : results.length === 0 ? (
                    <p className={styles.empty}>{t("tags.nothing_found")}</p>
                ) : (
                    <ul className={styles.list}>
                        {results.map((tag) => (
                            <li key={tag.id}>
                                {/* The whole row is the control, not the name
                                    inside it - a twelve-character word is a
                                    small target on a phone, and the rest of
                                    the row looked clickable anyway. */}
                                <button
                                    type="button"
                                    className={`${styles.row} ${styles.found} ${
                                        ownTag?.id === tag.id ? styles.own : ""
                                    }`}
                                    onClick={() => navigate(`/tags/${tag.id}`)}
                                >
                                    <span
                                        className={styles.name}
                                        style={{
                                            "--tag-color": tagColor(tag.color),
                                        }}
                                    >
                                        {tag.name}
                                    </span>

                                    {/* Members, not pixels: a tag found by
                                        name may hold no canvas at all, which
                                        is the whole reason the search
                                        exists. */}
                                    <span className={styles.members}>
                                        {tag.memberCount.toLocaleString()}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )
            ) : error && !standings ? (
                <p className={styles.empty}>{t("tags.couldnt_load_tags")}</p>
            ) : !standings ? (
                <p className={styles.empty}>{t("common.loading")}</p>
            ) : rows.length === 0 ? (
                <p className={styles.empty}>
                    {t("tags.nobody_has_claimed_any_pixels_yet")}
                </p>
            ) : (
                <ol className={styles.list}>
                    {rows.map((tag, index) => {
                        const className = `${styles.row} ${
                            ownTag?.id === tag.id ? styles.own : ""
                        }`;

                        const content = (
                            <>
                                <span className={styles.rank}>{index + 1}</span>

                                <span
                                    className={`${styles.name} ${
                                        tag.disbanded ? styles.gone : ""
                                    }`}
                                    style={{
                                        "--tag-color": tagColor(tag.color),
                                    }}
                                >
                                    {tag.name ?? t("tags.untagged")}
                                </span>

                                {/* Share of attributed pixels, as a bar behind
                                    the count - reads at a glance without a
                                    legend. */}
                                <span className={styles.count}>
                                    <span
                                        className={styles.bar}
                                        style={{
                                            width: total
                                                ? `${(tag.count / total) * 100}%`
                                                : "0%",
                                        }}
                                    />
                                    <span className={styles.value}>
                                        {tag.count.toLocaleString()}
                                    </span>
                                </span>
                            </>
                        );

                        return (
                            <li key={tag.id}>
                                {/* A disbanded tag keeps its pixels *and* its
                                    name while the name itself goes back on the
                                    market, so the board can carry it twice
                                    over. Struck through and inert rather than
                                    linked: the two are otherwise
                                    indistinguishable, and there is no page
                                    left to open for one of these. */}
                                {tag.disbanded ? (
                                    <div
                                        className={className}
                                        title={t("common.tag_disbanded")}
                                    >
                                        {content}
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className={className}
                                        onClick={() =>
                                            navigate(`/tags/${tag.id}`)
                                        }
                                    >
                                        {content}
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}

            {/* The way in. Without it a freshly founded tag is unreachable:
                it holds no pixels, so it never appears in the standings
                above - not even for the person who created it. */}
            {!ownTagInResults && (
                <div className={styles.footer}>
                    {!viewer ? (
                        <p className={styles.hint}>
                            {t("tags.sign_in_to_create_or_join_a_tag")}
                        </p>
                    ) : ownTag ? (
                        <button
                            type="button"
                            className={styles.mine}
                            style={{ "--tag-color": tagColor(ownTag.color) }}
                            onClick={() => navigate(`/tags/${ownTag.id}`)}
                        >
                            <span className={styles.mineLabel}>
                                {t("tags.your_tag")}
                            </span>
                            <span className={styles.mineName}>
                                {ownTag.name}
                            </span>
                        </button>
                    ) : (
                        <TagCreate />
                    )}
                </div>
            )}
        </WindowBox>
    );
}

/**
 * Hides the panel entirely for a season running without a tag war - a
 * leaderboard that can only ever read zero is worse than no panel.
 */
export function TagsPanel(props: TagsProps) {
    const tagsEnabled = useInfoStore(
        (state) => state.info?.tagsEnabled !== false,
    );

    if (!tagsEnabled) return null;

    return <Tags {...props} />;
}
