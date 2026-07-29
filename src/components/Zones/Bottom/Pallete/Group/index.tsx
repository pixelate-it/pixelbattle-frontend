import styles from "./index.module.css";
import type { ComponentChildren } from "preact";

interface PaletteGroupProps {
    children: ComponentChildren;
    scrollable?: boolean;
    spaced?: boolean;
}

export function PaletteGroup({
    children,
    scrollable,
    spaced,
}: PaletteGroupProps) {
    const className = [
        styles.group,
        scrollable ? styles.scrollable : null,
        spaced ? styles.spaced : null,
    ]
        .filter(Boolean)
        .join(" ");

    return <div className={className}>{children}</div>;
}
