import type { PropsWithChildren } from "preact/compat";
import styles from "./index.module.css";

interface CheckboxProps extends PropsWithChildren {
    name: string;
    onChange: (value: boolean) => void;
    syncValue?: boolean;
}

export function Checkbox({
    children,
    onChange,
    name,
    syncValue
}: CheckboxProps) {
    return (
        <div class={styles.wrapper}>
            <input
                class={styles.input}
                type="checkbox"
                name={name}
                onChange={(event) =>
                    onChange(Boolean(event.currentTarget.checked))
                }
                value={(syncValue as any as string) ?? ""}
                defaultValue={syncValue + ""}
            />

            <label for={name} class={styles.label}>
                {children}
            </label>
        </div>
    );
}
