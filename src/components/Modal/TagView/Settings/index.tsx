import { useState } from "preact/hooks";
import { Button, ColorPicker, ConfirmDialog, TextField } from "@components";
import { useTranslation } from "@hooks";
import { useModalStore, useNotificationsStore, useProfileStore } from "@stores";
import { AppFetch } from "@classes";
import { TagJoinMode, type Tag } from "@interfaces";
import styles from "./index.module.css";

interface SettingsProps {
    tag: Tag;
    onChange: () => void | Promise<void>;
}

/** What the swatch shows for a tag that has never had a colour set. */
const DEFAULT_COLOUR = "#ffffff";

export function Settings({ tag, onChange }: SettingsProps) {
    const { t } = useTranslation();
    const [name, setName] = useState(tag.name);
    const [colour, setColour] = useState(tag.colour ?? DEFAULT_COLOUR);
    const [picking, setPicking] = useState(false);
    const [busy, setBusy] = useState(false);

    const notify = useNotificationsStore((state) => state.addNotification);
    const { open, close } = useModalStore();
    const refreshProfile = useProfileStore((state) => state.fetch);

    const run = async (task: () => Promise<unknown>, done: string) => {
        setBusy(true);

        try {
            await task();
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
                    ...(colour !== (tag.colour ?? DEFAULT_COLOUR)
                        ? { colour }
                        : {}),
                }),
            t("Настройки сохранены"),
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
                            await refreshProfile();
                            close();
                        } catch {
                            // Toasted by AppFetch.
                        }
                    })();
                }}
            />,
        );

    const dirty =
        name !== tag.name || colour !== (tag.colour ?? DEFAULT_COLOUR);

    return (
        <div className={styles.wrapper}>
            <label className={styles.field}>
                <span className={styles.label}>{t("Название")}</span>
                <TextField
                    placeholder={t("Название")}
                    value={name}
                    onInput={setName}
                    min={1}
                    max={12}
                    disabled={busy}
                />
            </label>

            <div className={styles.field}>
                <span className={styles.label}>{t("Цвет")}</span>

                {/* A swatch that opens the app's own picker, rather than an
                    <input type="color"> - that opens the operating system's
                    colour dialog, which matches nothing else in the UI. */}
                <button
                    type="button"
                    className={styles.swatch}
                    style={{ "--swatch": colour }}
                    disabled={busy}
                    onClick={() => setPicking((value) => !value)}
                >
                    <span className={styles.swatchColor} />
                    <span className={styles.swatchHex}>
                        {colour.toUpperCase()}
                    </span>
                </button>

                {picking && (
                    <div className={styles.picker}>
                        {/* Mounted only while open, so its RGB/HSL state
                            starts fresh from the current colour each time. */}
                        <ColorPicker value={colour} onChange={setColour} />

                        <div className={styles.pickerActions}>
                            <Button onClick={() => setPicking(false)}>
                                {t("Готово")}
                            </Button>
                            <Button
                                type="danger"
                                onClick={() => {
                                    setColour(tag.colour ?? DEFAULT_COLOUR);
                                    setPicking(false);
                                }}
                            >
                                {t("Отмена")}
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            <Button onClick={save} disabled={busy || !dirty}>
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
