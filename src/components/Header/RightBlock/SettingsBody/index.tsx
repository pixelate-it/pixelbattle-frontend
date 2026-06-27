import { Checkbox, Parameter } from "@components";
import styles from "./index.module.css";
import { useSettingsStore, useWebsocketStore } from "@stores";

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();
    const settings = useSettingsStore();
    /*const modal = useModalStore();
    const keyboard = useKeyboardStore();
    const [enable, setEnable] = useState(false);*/

    /*useEffect(() => {
        setEnable(keyboard.mode === "enabled");
    }, [keyboard.mode]);*/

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
                name={"smoothing"}
                onChange={() => {
                    settings.toggleSmoothing();
                }}
                syncValue={settings.smoothing}
            >
                Сглаживание движений
            </Checkbox>
            {/*<Button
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
            )}*/}
        </div>
    );
}
