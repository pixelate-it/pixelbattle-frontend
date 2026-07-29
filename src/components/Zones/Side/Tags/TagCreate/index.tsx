import { useState } from "preact/hooks";
import { useLocation } from "preact-iso/router";
import { Button, Checkbox, TextField } from "@components";
import { useTranslation } from "@hooks";
import { useNotificationsStore, useProfileStore, useTagsStore } from "@stores";
import { AppFetch } from "@classes";
import { TagJoinMode } from "@interfaces";
import { isValidTagName } from "@utils";
import styles from "./index.module.css";

export function TagCreate() {
    const { t } = useTranslation();
    const { route: navigate } = useLocation();

    const [open, setOpen] = useState(false);
    const [name, setName] = useState("");
    const [joinMode, setJoinMode] = useState(TagJoinMode.Public);
    const [busy, setBusy] = useState(false);

    const notify = useNotificationsStore((state) => state.addNotification);
    const refreshProfile = useProfileStore((state) => state.fetch);
    const setTag = useProfileStore((state) => state.setTag);
    const fetchStandings = useTagsStore((state) => state.fetchStandings);

    const valid = isValidTagName(name);

    const submit = async () => {
        if (!valid || busy) return;

        setBusy(true);

        try {
            const tag = await AppFetch.createTag({ name, joinMode });

            notify({
                title: t("Теги"),
                message: t("Тег #{{name}} создан", { name: tag.name }),
                type: "success",
            });

            /* The founder is its first member, so the footer this form sits in
             * becomes their tag button. Applied from the response rather than
             * awaited from a refetch, so the form does not sit on the old
             * state while a round trip completes. */
            setTag({ id: tag.id, name: tag.name, color: tag.color ?? null });

            void refreshProfile();
            void fetchStandings();

            setOpen(false);
            setName("");
            navigate(`/tags/${tag.id}`);
        } catch {
            // AppFetch already toasted the server's reason (name taken, etc).
        } finally {
            setBusy(false);
        }
    };

    if (!open) {
        return (
            <Button onClick={() => setOpen(true)} full>
                {t("Создать тег")}
            </Button>
        );
    }

    return (
        <div className={styles.form}>
            <TextField
                placeholder={t("Название")}
                value={name}
                onInput={setName}
                min={1}
                max={12}
                disabled={busy}
            />

            {/* Shown only once something has been typed, so an untouched form
                does not greet people with a validation error. */}
            {name && !valid && (
                <p className={styles.error}>
                    {t("Только латиница, цифры, _ и - (до 12 символов)")}
                </p>
            )}

            <div className={styles.mode}>
                <Checkbox
                    name="tag-join-request"
                    syncValue={joinMode === TagJoinMode.Request}
                    disabled={busy}
                    onChange={(checked) =>
                        setJoinMode(
                            checked ? TagJoinMode.Request : TagJoinMode.Public,
                        )
                    }
                >
                    {t("Вступление по заявке")}
                </Checkbox>
            </div>

            <div className={styles.actions}>
                <Button onClick={() => setOpen(false)} disabled={busy}>
                    {t("Отмена")}
                </Button>
                <Button onClick={submit} disabled={busy || !valid}>
                    {t("Создать")}
                </Button>
            </div>
        </div>
    );
}
