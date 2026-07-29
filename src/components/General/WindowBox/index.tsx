import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import styles from "./index.module.css";

interface WindowProps {
    children: ComponentChildren;
    title: string;
    showTip?: boolean;
    onToggle?: (opened: boolean) => void;
    /**
     * Starts the panel open.
     *
     * Read once, on mount - this is for a panel a link asked for, not a
     * controlled prop. Toggling afterwards remains entirely the user's.
     */
    defaultOpen?: boolean;
}

export function WindowBox({
    children,
    title,
    onToggle,
    defaultOpen = false,
}: WindowProps) {
    const [opened, setOpened] = useState<boolean>(defaultOpen);

    /* The sidebar tracks which panels are open for its own layout and only
     * hears about it through onToggle - so a panel that opened itself has to
     * say so, or no room is reserved for it. */
    useEffect(() => {
        if (defaultOpen) onToggle?.(true);
    }, []);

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
