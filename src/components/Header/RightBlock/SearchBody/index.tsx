import { useEffect, useMemo, useState } from "preact/hooks";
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

    const runSearch = useMemo(
        () =>
            debounce(async (query: string, isId: boolean) => {
                setLoading(true);
                try {
                    const data = isId
                        ? await AppFetch.userProfile(query).then((p) => [p])
                        : await AppFetch.search(query);

                    setResults(data);
                } catch {
                    setResults([]);
                } finally {
                    setLoading(false);
                }
            }, 300),
        []
    );

    useEffect(() => {
        if (query.length < 2) {
            setResults([]);
            return;
        }

        const isId = /^\d+$/.test(query) && query.length >= 17;

        if (!isId && !USERNAME_PATTERN.test(query)) {
            setResults([]);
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
                <div className={styles.hint}>{t("search.at_least_2_characters")}</div>
            )}
            {loading && <div className={styles.hint}>{t("common.searching")}</div>}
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
