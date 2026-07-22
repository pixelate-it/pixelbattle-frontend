import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import styles from "./index.module.css";

interface WindowProps {
    children: ComponentChildren;
    title: string;
    showTip?: boolean;
    onToggle?: (opened: boolean) => void;
}

export function WindowBox({ children, title, onToggle }: WindowProps) {
    const [opened, setOpened] = useState<boolean>(false);

    const click = () => {
        const next = !opened;
        setOpened(next);
        onToggle?.(next);
    };

    return (
        <div className={`${styles.window} ${opened ? styles.opened : ""}`}>
            <label
                htmlFor={styles.window}
                className={styles.title}
                onClick={click}
            >
                {title}
            </label>
            <div className={styles.content}>
                <div className={styles.container}>{children}</div>
            </div>
        </div>
    );
}
