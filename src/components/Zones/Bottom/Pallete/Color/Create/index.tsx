import { useState } from "preact/hooks";
import { Button, ColorPicker, Icon } from "@components";
import { usePaletteStore } from "@stores";
import { useTranslation, useIsMobile } from "@hooks";
import { AppColor } from "@classes";
import styles from "./index.module.css";
import "./index.css";

interface ColorCreateProps {
    onToggle?: (open: boolean) => void;
}

export function ColorCreate({ onToggle }: ColorCreateProps) {
    const palette = usePaletteStore();
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const [color, setColor] = useState(palette.selected.toHex());
    const [open, setOpen] = useState(false);

    function onSelect() {
        toggle();

        palette.addAndSelect(new AppColor(color));
    }

    function toggle() {
        const next = !open;
        setOpen(next);
        onToggle?.(next);
    }

    function openPicker() {
        setColor(palette.selected.toHex());
        toggle();
    }

    return (
        <div className={styles.wrapper}>
            {open ? (
                <div className="color-picker">
                    {/* The picker body is shared with the tag color form -
                        see General/ColorPicker. Only this popup shell is
                        specific to the palette bar, because it is a positioned
                        bottom sheet on mobile (see index.css).

                        Mounted only while open, so its RGB/HSL state starts
                        fresh from `color` every time - which is what the old
                        openPicker() had to reset by hand. */}
                    <ColorPicker value={color} onChange={setColor} />

                    <div className={styles.buttons}>
                        <Button onClick={onSelect}>{t("common.done")}</Button>
                        <Button onClick={toggle} type="danger">
                            {t("common.cancel")}
                        </Button>
                    </div>
                </div>
            ) : null}

            {/* Hidden rather than just covered while open, but only on
                mobile - the rest of the bar around it collapses there
                (see Palette/index.tsx), so this button's own box no
                longer lines up with wherever the popup's bottom-anchored
                edge ends up, and could peek out past it. On desktop the
                bar stays put and the popup already sits right above the
                button without covering it, so hiding it there was just a
                regression - the button should stay visible. */}
            {!(open && isMobile) && (
                <button
                    onClick={openPicker}
                    className={styles.button}
                    title={t("palette.add_color")}
                >
                    <Icon icon="plus" />
                </button>
            )}
        </div>
    );
}
