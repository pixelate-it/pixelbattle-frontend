import { Button, Parameter } from "@components";
import styles from "./index.module.css";
import { useKeyboardStore, useModalStore, useWebsocketStore } from "@stores";
import { KeyBindsModalBody } from "./KeyBindsModalBody";
import { useEffect, useState } from "preact/hooks";

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();
    const modal = useModalStore();
    const keyboard = useKeyboardStore();
    const [enable, setEnable] = useState(false);

    useEffect(() => {
        setEnable(keyboard.mode === "enabled");
    }, [keyboard.mode]);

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
            <Button
                onClick={() => {
                    keyboard.setEnable(!enable);
                }}
            >
                {enable ? "Выключить" : "Включить"} горячие клавиши
            </Button>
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
