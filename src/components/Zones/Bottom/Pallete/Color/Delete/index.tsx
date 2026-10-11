import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "@components";
import { usePaletteStore } from "@stores";
import { useTranslation } from "@hooks";
import { config } from "@config";
import styles from "./index.module.css";

export const ColorDelete = () => {
    const palette = usePaletteStore();
    const { t } = useTranslation();
    const [shift, setShift] = useState<boolean>(false);
    const touchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
        undefined,
    );
    const [disabled, setDisabled] = useState<boolean>(true);

    function onKeyEvent(event: KeyboardEvent) {
        setShift(event.shiftKey);
    }

    function onClickStart(event: MouseEvent | TouchEvent) {
        event.preventDefault();
        if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
        if (!palette.isDefaultColors()) {
            touchTimerRef.current = setTimeout(() => {
                palette.reset();
            }, config.time.longPress);
            setDisabled(false);
        }
    }

    function onClickEnd(event: MouseEvent | TouchEvent) {
        event.preventDefault();
        if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
        if (event.shiftKey) {
            palette.reset();
            return;
        }
        if (!palette.isDefaultColor(palette.selected)) {
            palette.removeColor(palette.selected);
        }
        setDisabled(true);
    }

    function onClickCancel(event: MouseEvent | TouchEvent) {
        event.preventDefault();
        if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
        setDisabled(true);
    }

    /* This button is only rendered while the season runs no palette of its own
     * (`!seasonColors`), so a mode switched on over the socket can take it away
     * mid-press - and none of onClickEnd/onClickCancel fire for a button that
     * is removed rather than released, leaving the timer to reset the player's
     * palette after the button is gone. A layout effect, since Preact 11 defers
     * a passive effect's unmount cleanup until after the next paint. */
    useLayoutEffect(() => () => clearTimeout(touchTimerRef.current), []);

    useEffect(() => {
        document.addEventListener("keydown", onKeyEvent);
        document.addEventListener("keyup", onKeyEvent);

        return () => {
            document.removeEventListener("keydown", onKeyEvent);
            document.removeEventListener("keyup", onKeyEvent);
        };
    }, []);

    return (
        <button
            className={[
                styles.button,
                !disabled || shift || !palette.isDefaultColor(palette.selected)
                    ? ""
                    : styles.buttonDisabled,
            ].join(" ")}
            title={t("palette.delete_selected_color")}
            onMouseDown={onClickStart}
            onMouseUp={onClickEnd}
            onTouchStart={onClickStart}
            onTouchEnd={onClickEnd}
            onTouchCancel={onClickCancel}
        >
            <Icon icon="plus" className={styles.icon} />
        </button>
    );
};
