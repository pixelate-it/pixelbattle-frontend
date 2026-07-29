import { useEffect, useState } from "preact/hooks";
import { useNow, useTranslation } from "@hooks";
import { useNotificationsStore } from "@stores";
import { AppFetch } from "@classes";
import { formatRelativeTime } from "@utils";
import type { Tag, TagRequest } from "@interfaces";
import styles from "./index.module.css";

interface RequestsProps {
    tag: Tag;
    onChange: () => void | Promise<void>;
}

export function Requests({ tag, onChange }: RequestsProps) {
    const { t, locale } = useTranslation();
    const now = useNow();
    const [requests, setRequests] = useState<TagRequest[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const notify = useNotificationsStore((state) => state.addNotification);

    const load = () =>
        AppFetch.tagRequests(tag.id)
            .then(setRequests)
            .catch(() => setRequests([]));

    useEffect(() => {
        void load();
    }, [tag.id]);

    const resolve = async (request: TagRequest, accept: boolean) => {
        setBusy(request.id);

        try {
            if (accept) {
                const { joined } = await AppFetch.acceptTagRequest(
                    tag.id,
                    request.id,
                );

                notify({
                    title: t("Теги"),
                    /* The request resolves either way, but the applicant may
                       have joined elsewhere in the meantime - saying "accepted"
                       when nobody arrived would be a lie. */
                    message: joined
                        ? t("{{name}} принят", {
                              name: request.user?.username ?? "",
                          })
                        : t("Игрок уже состоит в другом теге"),
                    type: joined ? "success" : "error",
                });
            } else {
                await AppFetch.rejectTagRequest(tag.id, request.id);
                notify({
                    title: t("Теги"),
                    message: t("Заявка отклонена"),
                    type: "success",
                });
            }

            await load();
            await onChange();
        } catch {
            // Already resolved by another tab, or gone - AppFetch toasted it.
            await load();
        } finally {
            setBusy(null);
        }
    };

    if (!requests) return <p className={styles.state}>{t("Загрузка...")}</p>;

    if (requests.length === 0) {
        return <p className={styles.state}>{t("Нет заявок")}</p>;
    }

    return (
        <ul className={styles.list}>
            {requests.map((request) => (
                <li key={request.id} className={styles.row}>
                    <div className={styles.who}>
                        <span className={styles.name}>
                            {request.user?.username ?? t("Неизвестный игрок")}
                        </span>
                        <time
                            className={styles.when}
                            dateTime={new Date(request.createdAt).toISOString()}
                        >
                            {formatRelativeTime(request.createdAt, locale, now)}
                        </time>
                    </div>

                    <div className={styles.actions}>
                        <button
                            type="button"
                            className={styles.accept}
                            disabled={busy === request.id}
                            onClick={() => void resolve(request, true)}
                        >
                            {t("Принять")}
                        </button>
                        <button
                            type="button"
                            className={styles.reject}
                            disabled={busy === request.id}
                            onClick={() => void resolve(request, false)}
                        >
                            {t("Отклонить")}
                        </button>
                    </div>
                </li>
            ))}
        </ul>
    );
}
