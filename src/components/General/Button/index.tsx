import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { config } from "@config";
import styles from "./index.module.css";

interface BaseButton {
    children: ComponentChildren;
    type?: "primary" | "secondary" | "danger";
    disabled?: boolean;
    full?: boolean;
    title?: string;
}

interface LinkButton {
    href: string;
}

interface ActionButton {
    onClick: () => void;
    /**
     * The larger version of the same action, on a held press - every stencil
     * rather than this one, say.
     *
     * Fires *instead* of `onClick`: the click the browser still sends on
     * release is swallowed, so one press never does both.
     */
    onLongPress?: () => void;
}

type ButtonProps = BaseButton & (LinkButton | ActionButton);

export function Button(props: ButtonProps) {
    const className = [
        styles.button,
        styles[props.type ?? "primary"],
        props.disabled ? styles.disabled : null,
        props.full ? styles.full : null,
    ].join(" ");

    if ("href" in props) {
        return (
            <a href={props.href} className={className} title={props.title}>
                {props.children}
            </a>
        );
    }

    return (
        <ActionButtonElement
            {...props}
            className={className}
            title={props.title}
        />
    );
}

function ActionButtonElement({
    className,
    children,
    disabled,
    title,
    onClick,
    onLongPress,
}: ActionButton & {
    className: string;
    children: ComponentChildren;
    disabled?: boolean;
    title?: string;
}) {
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    /** Whether the press being released has already done its bigger job. */
    const held = useRef(false);

    const start = () => {
        if (!onLongPress || disabled) return;

        held.current = false;
        timer.current = setTimeout(() => {
            held.current = true;
            onLongPress();
        }, config.time.longPress);
    };

    /* Also on leave and cancel: a press dragged off the button, or taken over
     * by a scroll, never releases on it - and a timer left running would fire
     * the destructive half of the button long after the finger had gone. */
    const stop = () => clearTimeout(timer.current);

    /* And on unmount, since none of those three events fire when the button is
     * removed from the DOM rather than released - a mode change taking the
     * palette's delete button away mid-press, say. `onLongPress` is the
     * destructive half of every button that has one (remove every stencil,
     * reset the palette), so a timer outliving its button fires it with
     * nothing left on screen to explain what happened.
     *
     * A layout effect, because Preact 11 runs a passive effect's unmount
     * cleanup after the next paint rather than during the unmount, which
     * leaves the timer a frame to fire in after the button is gone. */
    useLayoutEffect(() => stop, []);

    return (
        <button
            className={className}
            onClick={() => {
                if (held.current) {
                    held.current = false;
                    return;
                }

                onClick();
            }}
            onPointerDown={start}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
            disabled={disabled}
            title={title}
        >
            {children}
        </button>
    );
}
