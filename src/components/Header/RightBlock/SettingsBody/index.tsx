import { Button, Checkbox, Parameter, TextField } from "@components";
import styles from "./index.module.css";
import {
    useKeyboardStore,
    useModalStore,
    useSettingsStore,
    useWebsocketStore
} from "@stores";
import { useIsTouchDevice } from "@hooks";
import { config } from "@config";
import { KeyBindsModalBody } from "./KeyBindsModalBody";

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();
    const modal = useModalStore();
    const keyboard = useKeyboardStore();
    const settings = useSettingsStore();
    const isTouchDevice = useIsTouchDevice();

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
                        Пипетка при долгом нажатии
                    </Checkbox>
                    {settings.longPressPicker.enabled && (
                        <div className={styles.cursor}>
                            <label htmlFor="">Задержка (мс)</label>
                            <TextField
                                placeholder="мс"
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
                        Функция горячих клавиш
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
                            Привязка клавиш
                        </Button>
                    )}
                </>
            )}

            <div className={styles.cursor}>
                <label htmlFor="">Режимы курсора</label>
                <Button
                    onClick={() => {
                        settings.toggleSmoothing();
                    }}
                >
                    {settings.cursorMode === "visible"
                        ? "Виден"
                        : settings.cursorMode === "smooth-visible"
                          ? "Плавный"
                          : "Скрыт"}
                </Button>
            </div>
        </div>
    );
}
