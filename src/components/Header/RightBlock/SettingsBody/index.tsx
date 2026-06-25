import { Button, Checkbox, Parameter } from "@components";
import styles from "./index.module.css";
import { useKeyboardStore, useModalStore, useWebsocketStore } from "@stores";
import { KeyBindsModalBody } from "./KeyBindsModalBody";

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();
    const modal = useModalStore();
    const keyboard = useKeyboardStore();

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
                name={""}
                onChange={(value) => {
                    keyboard.setEnable(value);
                }}
                syncValue={keyboard.mode === "enabled"}
            >
                Включить горячие клавиши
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
        </div>
    );
}
