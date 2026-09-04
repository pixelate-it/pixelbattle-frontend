import { Button, Checkbox, Parameter, TextField } from "@components";
import styles from "./index.module.css";
import {
    useKeyboardStore,
    useModalStore,
    useSettingsStore,
    useWebsocketStore,
} from "@stores";
import { useIsTouchDevice, useTranslation } from "@hooks";
import { SUPPORTED_LOCALES, draftValue, settleDraft } from "@utils";
import { config } from "@config";
import { useState } from "preact/hooks";
import { KeyBindsModalBody } from "./KeyBindsModalBody";
import { OpenSourceModalBody } from "./OpenSourceModalBody";

const LOCALE_NAMES = {
    ru: "Русский",
    en: "English",
};

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();
    const modal = useModalStore();
    const keyboard = useKeyboardStore();
    const settings = useSettingsStore();
    const isTouchDevice = useIsTouchDevice();
    const { t, locale, setLocale } = useTranslation();

    /* The delay box is typed into, so it cannot render straight from the
     * store: the store clamps to [minMs, maxMs], and feeding a clamped value
     * back into a field being edited leaves only the two bounds reachable.
     * The draft is what the user sees; the store gets a value once one is
     * actually valid, and the bounds are applied when editing ends. */
    const durationBounds = {
        min: config.longPressPicker.minMs,
        max: config.longPressPicker.maxMs,
    };
    const [durationDraft, setDurationDraft] = useState(
        String(settings.longPressPicker.durationMs),
    );

    return (
        <div className={styles.wrapper}>
            <div className={styles.section}>
                <div className={styles.sectionTitle}>{t("Соединение")}</div>
                <div className={styles.params}>
                    <Parameter
                        value={`${Math.round(lastRTT)}ms`}
                        label={"LAST RTT"}
                    />
                    <Parameter
                        value={`${Math.round(averageRTT)}ms`}
                        label={"AVG RTT"}
                    />
                    <Parameter
                        value={`${Math.round(jitter)}ms`}
                        label={"Jitter"}
                    />
                </div>
            </div>

            <hr className={styles.divider} />

            <div className={styles.section}>
                <div className={styles.sectionTitle}>{t("Управление")}</div>
                {isTouchDevice ? (
                    <>
                        <Checkbox
                            name={"long-press-picker"}
                            onChange={() => settings.toggleLongPressPicker()}
                            syncValue={settings.longPressPicker.enabled}
                        >
                            {t("Пипетка при долгом нажатии")}
                        </Checkbox>
                        {settings.longPressPicker.enabled && (
                            <div className={styles.cursor}>
                                <label htmlFor="">{t("Задержка (мс)")}</label>
                                <TextField
                                    placeholder={t("мс")}
                                    type="number"
                                    min={durationBounds.min}
                                    max={durationBounds.max}
                                    value={durationDraft}
                                    onInput={(value) => {
                                        setDurationDraft(value);

                                        const valid = draftValue(
                                            value,
                                            durationBounds,
                                        );
                                        if (valid !== null)
                                            settings.setLongPressPickerDuration(
                                                valid,
                                            );
                                    }}
                                    onBlur={(value) => {
                                        const settled = settleDraft(
                                            value,
                                            settings.longPressPicker
                                                .durationMs,
                                            durationBounds,
                                        );

                                        settings.setLongPressPickerDuration(
                                            settled,
                                        );
                                        setDurationDraft(String(settled));
                                    }}
                                />
                            </div>
                        )}
                    </>
                ) : (
                    <>
                        <Checkbox
                            name={"hot-keys"}
                            onChange={() => {
                                keyboard.setEnable(
                                    keyboard.mode !== "enabled",
                                );
                            }}
                            syncValue={keyboard.mode !== "disabled"}
                        >
                            {t("Функция горячих клавиш")}
                        </Checkbox>
                        {/* Any mode but "disabled". Testing for "enabled" alone
                            meant a binding left half-made - the picker opened, then
                            the panel closed without a key being pressed - came back
                            to a settings screen with the button that opens it
                            missing, and no way in to finish or cancel it. The
                            picker's own modal now backs the mode out on the way
                            (see KeyBindsModalBody), so this is belt and braces for
                            any other route out of it. */}
                        {keyboard.mode !== "disabled" && (
                            <Button
                                type="secondary"
                                full
                                onClick={() => {
                                    modal.open(
                                        "Настройки горячих клавиш",
                                        <KeyBindsModalBody></KeyBindsModalBody>,
                                    );
                                }}
                            >
                                {t("Привязка клавиш")}
                            </Button>
                        )}
                    </>
                )}
            </div>

            <hr className={styles.divider} />

            <div className={styles.section}>
                <div className={styles.sectionTitle}>{t("Интерфейс")}</div>
                <div className={styles.cursor}>
                    <label htmlFor="">{t("Режимы курсора")}</label>
                    <Button
                        onClick={() => {
                            settings.toggleSmoothing();
                        }}
                    >
                        {settings.cursorMode === "visible"
                            ? t("Виден")
                            : settings.cursorMode === "smooth-visible"
                              ? t("Плавный")
                              : t("Скрыт")}
                    </Button>
                </div>

                {!isTouchDevice && (
                    <div className={styles.cursor}>
                        <label htmlFor="">{t("Позиция кулдауна")}</label>
                        <Button
                            onClick={() => {
                                settings.toggleCooldownPosition();
                            }}
                        >
                            {settings.cooldownPosition === "bottom"
                                ? t("Снизу")
                                : t("У курсора")}
                        </Button>
                    </div>
                )}

                <div className={styles.cursor}>
                    <label htmlFor="">{t("Язык")}</label>
                    <Button
                        onClick={() => {
                            const next =
                                SUPPORTED_LOCALES[
                                    (SUPPORTED_LOCALES.indexOf(locale) + 1) %
                                        SUPPORTED_LOCALES.length
                                ];

                            setLocale(next);
                        }}
                    >
                        {LOCALE_NAMES[locale]}
                    </Button>
                </div>
            </div>

            <hr className={styles.divider} />

            <div className={styles.section}>
                <div className={styles.sectionTitle}>{t("about.section_title")}</div>
                <Button
                    type="secondary"
                    full
                    onClick={() => {
                        modal.open(
                            t("about.open_source"),
                            <OpenSourceModalBody></OpenSourceModalBody>,
                        );
                    }}
                >
                    {t("about.technologies_used")}
                </Button>
            </div>
        </div>
    );
}
