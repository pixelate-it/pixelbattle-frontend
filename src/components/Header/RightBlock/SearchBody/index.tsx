import { useEffect, useState } from "preact/hooks";
import { ProfileView, TextField } from "@components";
import type { ProfileSearch } from "@interfaces";
import { useModalStore } from "@stores";
import { useTranslation } from "@hooks";
import { AppFetch } from "@classes";
import styles from "./index.module.css";

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;

export function SearchBody() {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ProfileSearch>([]);
    const [loading, setLoading] = useState(false);
    const open = useModalStore((m) => m.open);
    const { t } = useTranslation();

    const openProfile = async (id: string) => {
        const profile = await AppFetch.userProfile(id);
        open("Профиль", <ProfileView profile={profile} />);
    };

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

        const timer = setTimeout(async () => {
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
        }, 300);

        return () => clearTimeout(timer);
    }, [query]);

    return (
        <div className={styles.wrapper}>
            <TextField
                type="text"
                placeholder="nickname / id"
                value={query}
                onInput={setQuery}
                max={20}
            />
            {loading && <div className={styles.hint}>{t("Поиск...")}</div>}
            {!loading && query.length >= 2 && results.length === 0 && (
                <div className={styles.hint}>{t("Никого не найдено")}</div>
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
