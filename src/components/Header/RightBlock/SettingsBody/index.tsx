import { Button, Checkbox, Parameter, TextField } from "@components";
import styles from "./index.module.css";
import {
    useKeyboardStore,
    useModalStore,
    useSettingsStore,
    useWebsocketStore
} from "@stores";
import { useIsTouchDevice, useTranslation } from "@hooks";
import { SUPPORTED_LOCALES } from "@utils";
import { config } from "@config";
import { KeyBindsModalBody } from "./KeyBindsModalBody";

const LOCALE_NAMES = {
    ru: "Русский",
    en: "English"
};

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();
    const modal = useModalStore();
    const keyboard = useKeyboardStore();
    const settings = useSettingsStore();
    const isTouchDevice = useIsTouchDevice();
    const { t, locale, setLocale } = useTranslation();

    return (
        <div className={styles.wrapper}>
            <div className={styles.params}>
                <Parameter
                    value={`${Math.round(lastRTT)}ms`}
                    label={"LAST RTT"}
                />
                <Parameter
                    value={`${Math.round(averageRTT)}ms`}
                    label={"AVG RTT"}
                />
                <Parameter value={`${Math.round(jitter)}ms`} label={"Jitter"} />
            </div>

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
                                min={config.longPressPicker.minMs}
                                max={config.longPressPicker.maxMs}
                                value={settings.longPressPicker.durationMs + ""}
                                onInput={(value) => {
                                    if (!isNaN(value as any)) {
                                        settings.setLongPressPickerDuration(
                                            Number(value)
                                        );
                                    }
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
                            keyboard.setEnable(keyboard.mode !== "enabled");
                        }}
                        syncValue={keyboard.mode !== "disabled"}
                    >
                        {t("Функция горячих клавиш")}
                    </Checkbox>
                    {keyboard.mode === "enabled" && (
                        <Button
                            onClick={() => {
                                modal.open(
                                    "Настройки горячих клавиш",
                                    <KeyBindsModalBody></KeyBindsModalBody>
                                );
                            }}
                        >
                            {t("Привязка клавиш")}
                        </Button>
                    )}
                </>
            )}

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
    );
}
