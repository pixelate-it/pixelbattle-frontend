import { Button, Checkbox, Parameter } from "@components";
import styles from "./index.module.css";
import {
    useKeyboardStore,
    useModalStore,
    useSettingsStore,
    useWebsocketStore
} from "@stores";
import { KeyBindsModalBody } from "./KeyBindsModalBody";

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();
    const modal = useModalStore();
    const keyboard = useKeyboardStore();
    const settings = useSettingsStore();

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
