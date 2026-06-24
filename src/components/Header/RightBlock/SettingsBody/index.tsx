import { Button, Parameter } from "@components";
import styles from "./index.module.css";
import { useWebsocketStore } from "@stores";

export function SettingsBody() {
    const { lastRTT, averageRTT, jitter } = useWebsocketStore();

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
            {/* <Button href="/logout">Сохранить</Button> */}
        </div>
    );
}
