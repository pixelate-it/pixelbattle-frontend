import { type PropsWithChildren } from "preact/compat";
import styles from "./index.module.css";

interface CheckboxProps extends PropsWithChildren {
    /** Must be unique on the page - it is the id the label points at. */
    name: string;
    onChange: (value: boolean) => void;
    syncValue?: boolean;
    disabled?: boolean;
}

export function Checkbox({
    children,
    onChange,
    name,
    syncValue,
    disabled,
}: CheckboxProps) {
    return (
        <div class={styles.wrapper}>
            <input
                class={styles.input}
                type="checkbox"
                /* `for` references an id, not a name. Without this the label
                   was associated with nothing and clicking the text - the
                   obvious target, since the box is 20px - did nothing. */
                id={name}
                name={name}
                onChange={(event) =>
                    onChange(Boolean(event.currentTarget.checked))
                }
                checked={syncValue}
                disabled={disabled}
            />

            <label for={name} class={styles.label}>
                {children}
            </label>
        </div>
    );
}
