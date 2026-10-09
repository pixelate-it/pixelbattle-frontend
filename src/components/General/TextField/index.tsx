import type { AccessibleInputHTMLAttributes } from "preact";
import styles from "./index.module.css";

interface TextFieldProps {
    placeholder: string;
    value?: string;
    onInput: (value: string) => void;
    /**
     * Fires when editing ends. A bounded field needs this: enforcing the
     * bounds on every keystroke makes the field impossible to type into (see
     * `@utils`' numericField), so the correction belongs here instead.
     */
    onBlur?: (value: string) => void;
    min?: number;
    max?: number;
    /**
     * A number input's arrow/wheel increment, and with it what the browser
     * treats as a valid entry - `step={1}` is what makes the spinner walk in
     * whole numbers and marks a typed fraction invalid.
     */
    step?: number;
    type?: "text" | "number" | "datetime-local";
    defaultValue?: string;
    disabled?: boolean;
}

export const TextField = ({
    placeholder,
    onInput,
    onBlur,
    min,
    max,
    step,
    type = "text",
    defaultValue,
    value,
    disabled,
}: TextFieldProps) => {
    // min/max mean "length" on a text input and "value" on a number one;
    // forwarding both to a datetime-local input would instead be read as a
    // date range, so each pair only goes where it actually applies.
    const isText = type === "text";
    const isNumber = type === "number";

    // Preact 11 types `<input>` as a union discriminated by `type` (which
    // roles each input type may take), and a `type` that is itself a union
    // matches no single branch of it - none of these three takes a role, so
    // asserting the attribute alone is all that is lost.
    const typed = { type } as AccessibleInputHTMLAttributes<HTMLInputElement>;

    return (
        <input
            {...typed}
            className={styles.input}
            value={value}
            placeholder={placeholder}
            onInput={(event) => onInput(event.currentTarget.value)}
            onBlur={(event) => onBlur?.(event.currentTarget.value)}
            defaultValue={defaultValue}
            disabled={disabled}
            minLength={isText ? min : undefined}
            maxLength={isText ? max : undefined}
            min={isNumber ? min : undefined}
            max={isNumber ? max : undefined}
            step={isNumber ? step : undefined}
        />
    );
};
