import styles from "./index.module.css";

interface RangeProps {
    /** Must be unique on the page - it is the id the label points at. */
    name: string;
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    /** Rendered beside the label - "2.0x", "128". Omitted shows the raw value. */
    display?: string;
    disabled?: boolean;
    /**
     * Label, slider and readout on one row instead of stacked.
     *
     * For a dense bar (the palette's channels) rather than a settings list,
     * where the label has room to sit above its own control.
     */
    inline?: boolean;
    /**
     * The thumb's colour, for a slider whose position *is* the value being
     * chosen (a colour channel). Left out, it takes the accent colour.
     */
    fill?: string;
    onChange: (value: number) => void;
}

/**
 * A labelled `<input type="range">`.
 *
 * `onChange` fires on `input`, not on `change`: every slider here drives
 * something the user is looking at while they drag it - the colour under the
 * cursor, the zoom the next keypress will use - and waiting for the pointer to
 * come up makes the control feel like it is lagging a frame behind the hand.
 */
export function Range({
    name,
    label,
    value,
    min,
    max,
    step = 1,
    display,
    disabled,
    inline,
    fill,
    onChange,
}: RangeProps) {
    return (
        <div class={`${styles.wrapper} ${inline ? styles.inline : ""}`}>
            <label for={name} class={styles.label}>
                {label}
            </label>
            <input
                id={name}
                name={name}
                class={styles.input}
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                disabled={disabled}
                style={fill ? { "--range-fill": fill } : undefined}
                onInput={(event) => onChange(Number(event.currentTarget.value))}
            />
            <span class={styles.value}>{display ?? value}</span>
        </div>
    );
}
