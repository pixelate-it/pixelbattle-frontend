import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { debounce } from "es-toolkit";
import { TextField } from "@components";
import type { ProfileSearch } from "@interfaces";
import { useTranslation } from "@hooks";
import { USERNAME_PATTERN } from "@utils";
import { AppFetch } from "@classes";
import styles from "./index.module.css";

export function SearchBody() {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ProfileSearch>([]);
    const [loading, setLoading] = useState(false);
    const { route: navigate } = useLocation();
    const { t } = useTranslation();

    const openProfile = (id: string) => navigate(`/users/${id}`);

    /* What the request still in flight was sent for.
     *
     * `debounce().cancel()` only drops a call that has not fired yet, so the
     * effect's cleanup does nothing about one already awaiting a response. Two
     * searches in quick succession could land out of order and leave the list
     * showing answers for a term the user had moved past - and the plainer
     * case needs no reordering at all: deleting back down to one character
     * clears the list, and the earlier response then fills it in again for a
     * query that is no longer being made. */
    const issuedFor = useRef<string | null>(null);

    const runSearch = useMemo(
        () =>
            debounce(async (query: string, isId: boolean) => {
                issuedFor.current = query;
                setLoading(true);

                try {
                    const data = isId
                        ? await AppFetch.userProfile(query).then((p) => [p])
                        : await AppFetch.search(query);

                    if (issuedFor.current !== query) return;

                    setResults(data);
                } catch {
                    if (issuedFor.current !== query) return;

                    setResults([]);
                } finally {
                    if (issuedFor.current === query) setLoading(false);
                }
            }, 300),
        [],
    );

    // Nothing in flight is wanted any more - see `issuedFor`.
    const clear = () => {
        issuedFor.current = null;
        setResults([]);
        setLoading(false);
    };

    useEffect(() => {
        if (query.length < 2) {
            clear();
            return;
        }

        const isId = /^\d+$/.test(query) && query.length >= 17;

        if (!isId && !USERNAME_PATTERN.test(query)) {
            clear();
            return;
        }

        runSearch(query, isId);

        return () => runSearch.cancel();
    }, [query, runSearch]);

    return (
        <div className={styles.wrapper}>
            <TextField
                type="text"
                placeholder="nickname / id"
                value={query}
                onInput={setQuery}
                max={20}
            />
            {/* The threshold is silent otherwise: one character types into a
                field that never answers, which reads as a broken search
                rather than as a rule. */}
            {query.length < 2 && (
                <div className={styles.hint}>
                    {t("search.at_least_2_characters")}
                </div>
            )}
            {loading && (
                <div className={styles.hint}>{t("common.searching")}</div>
            )}
            {!loading && query.length >= 2 && results.length === 0 && (
                <div className={styles.hint}>{t("search.no_one_found")}</div>
            )}
            <div className={styles.results}>
                {results.map((user) => (
                    <button
                        key={user.id}
                        className={styles.result}
                        onClick={() => openProfile(user.id)}
                    >
                        {user.username}
                        <span className={styles.id}>{user.id}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}
