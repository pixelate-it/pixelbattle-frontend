import { Button, Parameter } from "@components";
import styles from "./index.module.css";
import { useWebsocketStore } from "@stores";

export function SettingsBody() {
    const { rtt, jitter } = useWebsocketStore();

    return (
        <div className={styles.wrapper}>
            Что-то типа настроек
            <div className={styles.params}>
                <Parameter value={`${Math.round(rtt)}ms`} label={"RTT"} />
                <Parameter value={`${Math.round(jitter)}ms`} label={"Jitter"} />
            </div>
            {/* <Button href="/logout">Сохранить</Button> */}
        </div>
    );
}
