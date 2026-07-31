import { useState } from "preact/hooks";
import { Button, ColorPicker, ConfirmDialog, TextField } from "@components";
import { useTranslation } from "@hooks";
import { useModalStore, useNotificationsStore, useProfileStore } from "@stores";
import { AppFetch } from "@classes";
import { TagJoinMode, type Tag } from "@interfaces";
import { isValidTagName, TAG_NAME_MAX_LENGTH } from "@utils";
import styles from "./index.module.css";

interface SettingsProps {
    tag: Tag;
    onChange: () => void | Promise<void>;
}

/** What the swatch shows for a tag that has never had a color set. */
const DEFAULT_COLOR = "#ffffff";

export function Settings({ tag, onChange }: SettingsProps) {
    const { t } = useTranslation();
    const [name, setName] = useState(tag.name);
    const [color, setColor] = useState(tag.color ?? DEFAULT_COLOR);
    const [picking, setPicking] = useState(false);
    const [busy, setBusy] = useState(false);

    const notify = useNotificationsStore((state) => state.addNotification);
    const { open, close } = useModalStore();
    const refreshProfile = useProfileStore((state) => state.fetch);
    const setTag = useProfileStore((state) => state.setTag);
    const viewer = useProfileStore((state) => state.user);

    const run = async <T,>(
        task: () => Promise<T>,
        done: string,
        apply?: (result: T) => void,
    ) => {
        setBusy(true);

        try {
            const result = await task();

            apply?.(result);
            notify({ title: t("Теги"), message: done, type: "success" });
            await onChange();
        } catch {
            // AppFetch surfaced the server's message already.
        } finally {
            setBusy(false);
        }
    };

    const save = () =>
        run(
            () =>
                AppFetch.patchTag(tag.id, {
                    // Only send what actually changed, so an untouched field
                    // never trips the name-taken check against itself.
                    ...(name !== tag.name ? { name } : {}),
                    ...(color !== (tag.color ?? DEFAULT_COLOR)
                        ? { color }
                        : {}),
                }),
            t("Настройки сохранены"),
            /* The owner is a member of their own tag, so a rename or a recolor
             * is also a change to the chip on their profile and in the sidebar.
             * Guarded by id in case an owner is somehow editing a tag they do
             * not belong to. */
            (updated) => {
                if (viewer?.tag?.id !== tag.id) return;

                setTag({
                    id: updated.id,
                    name: updated.name,
                    color: updated.color ?? null,
                });
            },
        );

    const toggleMode = () =>
        run(
            () =>
                AppFetch.patchTag(tag.id, {
                    joinMode:
                        tag.joinMode === TagJoinMode.Public
                            ? TagJoinMode.Request
                            : TagJoinMode.Public,
                }),
            t("Способ вступления изменён"),
        );

    const disband = () =>
        open(
            t("Роспуск тега"),
            <ConfirmDialog
                message="Тег будет распущен, а все участники исключены. Это действие необратимо."
                confirmLabel="Распустить"
                onConfirm={() => {
                    void (async () => {
                        try {
                            await AppFetch.disbandTag(tag.id);
                            notify({
                                title: t("Теги"),
                                message: t("Тег распущен"),
                                type: "success",
                            });

                            /* The owner is a member too, so the tag they just
                             * dissolved has to leave their profile at once -
                             * the sidebar footer goes straight back to
                             * offering "create a tag". */
                            setTag(null);
                            void refreshProfile();
                            close();
                        } catch {
                            // Toasted by AppFetch.
                        }
                    })();
                }}
            />,
        );

    const dirty = name !== tag.name || color !== (tag.color ?? DEFAULT_COLOR);

    /* The same check the create form runs, and for the same reason: without it
     * the only way to learn the rule is a 400 from the server, which arrives as
     * a validation error naming no rule at all. */
    const validName = isValidTagName(name);

    return (
        <div className={styles.wrapper}>
            <label className={styles.field}>
                <span className={styles.label}>{t("Название")}</span>
                <TextField
                    placeholder={t("Название")}
                    value={name}
                    onInput={setName}
                    min={1}
                    max={TAG_NAME_MAX_LENGTH}
                    disabled={busy}
                />

                {/* Same wording as the create form, shown on the same terms:
                    only once the field holds something that would be refused,
                    so opening the settings is not an accusation. */}
                {name && !validName && (
                    <p className={styles.error}>
                        {t("Только латиница, цифры, _ и - (до 12 символов)")}
                    </p>
                )}
            </label>

            <div className={styles.field}>
                <span className={styles.label}>{t("Цвет")}</span>

                {/* A swatch that opens the app's own picker, rather than an
                    <input type="color"> - that opens the operating system's
                    color dialog, which matches nothing else in the UI. */}
                <button
                    type="button"
                    className={styles.swatch}
                    style={{ "--swatch": color }}
                    disabled={busy}
                    onClick={() => setPicking((value) => !value)}
                >
                    <span className={styles.swatchColor} />
                    <span className={styles.swatchHex}>
                        {color.toUpperCase()}
                    </span>
                </button>

                {picking && (
                    <div className={styles.picker}>
                        {/* Mounted only while open, so its RGB/HSL state
                            starts fresh from the current color each time. */}
                        <ColorPicker value={color} onChange={setColor} />

                        <div className={styles.pickerActions}>
                            <Button onClick={() => setPicking(false)}>
                                {t("Готово")}
                            </Button>
                            <Button
                                type="danger"
                                onClick={() => {
                                    setColor(tag.color ?? DEFAULT_COLOR);
                                    setPicking(false);
                                }}
                            >
                                {t("Отмена")}
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            <Button onClick={save} disabled={busy || !dirty || !validName}>
                {t("Сохранить")}
            </Button>

            <hr className={styles.separator} />

            <div className={styles.field}>
                <span className={styles.label}>{t("Вступление")}</span>
                <Button onClick={toggleMode} disabled={busy}>
                    {tag.joinMode === TagJoinMode.Public
                        ? t("Свободное")
                        : t("По заявке")}
                </Button>
            </div>

            <hr className={styles.separator} />

            <Button type="danger" onClick={disband} disabled={busy}>
                {t("Распустить тег")}
            </Button>
        </div>
    );
}
