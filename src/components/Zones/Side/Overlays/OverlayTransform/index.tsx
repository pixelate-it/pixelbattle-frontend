import { useEffect, useState } from "preact/hooks";
import { Button, Icon, TextField } from "@components";
import { useInfoStore, useOverlayStore } from "@stores";
import { useTranslation } from "@hooks";
import { canvasCorner, draftValue, settleDraft } from "@utils";
import type { NumericBounds } from "@utils";
import { useUploadImage } from "../useUploadImage";
import styles from "./index.module.css";

/* Feature-detected once, not per render - see ImageSelect's own copy of
   this. */
const canPasteFromClipboard =
    typeof navigator !== "undefined" && Boolean(navigator.clipboard?.read);

export const OverlayTransform = () => {
    const overlays = useOverlayStore();

    const info = useInfoStore();
    const { t } = useTranslation();

    const [prevActive, setPrevActive] = useState(false);
    const [nextActive, setNextActive] = useState(false);

    const { addImage, pasteFromClipboard } = useUploadImage();

    /* `position` is a canonical coordinate (see useOverlayStore), not a
     * render position - its valid range after an expansion is
     * [corner, corner + width), not [0, width). */
    const corner = canvasCorner(info.info?.canvas);

    useEffect(() => {
        setPrevActive(overlays.current > 0);
        setNextActive(overlays.current + 1 < overlays.overlays.length);
    }, [overlays.current, overlays.overlays.length]);

    const overlay = overlays.overlays[overlays.current];

    function changeCoords(type: "x" | "y", value: number) {
        const { position } = overlays.overlays[overlays.current];

        overlays.setPosition(
            position
                .clone()
                .set(
                    type === "x" ? value : position.x,
                    type === "y" ? value : position.y,
                ),
        );
    }

    return (
        <div class={styles.wrapper}>
            <div class={styles.image}>
                <p class={styles.imageName}>
                    {overlays.overlays[overlays.current].imageName}
                </p>
                <Button onClick={addImage} type="primary">
                    <Icon icon="open-folder" />
                </Button>
                {canPasteFromClipboard && (
                    <Button
                        onClick={pasteFromClipboard}
                        type="primary"
                        title={t("overlays.paste_from_clipboard")}
                    >
                        <Icon icon="clipboard" />
                    </Button>
                )}
            </div>
            <div class={styles.actions}>
                <Button
                    onClick={overlays.prevImage}
                    type="primary"
                    disabled={!prevActive}
                >
                    <Icon icon="left" />
                </Button>

                <Button onClick={addImage} type="primary">
                    <Icon icon="plus" />
                </Button>
                {/* Held, it clears the lot - the same gesture the palette's
                    delete uses for the same escalation. */}
                <Button
                    onClick={overlays.removeImage}
                    onLongPress={overlays.removeAll}
                    type="danger"
                    title={t("overlays.remove_overlay_hold_to_remove_all")}
                >
                    <Icon icon="plus" className={styles.removeIcon} />
                </Button>

                <Button
                    onClick={overlays.nextImage}
                    type="primary"
                    disabled={!nextActive}
                >
                    <Icon icon="left" className={styles.rightIcon} />
                </Button>
            </div>
            <div class={styles.groups}>
                <div class={styles.group}>
                    <p class={styles.groupTitle}>{t("overlays.coordinates")}</p>
                    <div class={styles.coordinates}>
                        <NumberField
                            key={`x-${overlays.current}`}
                            min={corner.x}
                            max={
                                info.info
                                    ? corner.x + info.info.canvas.width
                                    : undefined
                            }
                            placeholder={t("overlays.x_coordinate")}
                            value={overlay.position.x}
                            onCommit={(value) => changeCoords("x", value)}
                        />
                        <NumberField
                            key={`y-${overlays.current}`}
                            min={corner.y}
                            max={
                                info.info
                                    ? corner.y + info.info.canvas.height
                                    : undefined
                            }
                            placeholder={t("overlays.y_coordinate")}
                            value={overlay.position.y}
                            onCommit={(value) => changeCoords("y", value)}
                        />
                    </div>
                </div>
                <div class={styles.group}>
                    <p class={styles.groupTitle}>{t("overlays.opacity")}</p>
                    <NumberField
                        key={`opacity-${overlays.current}`}
                        min={0}
                        max={100}
                        bounded
                        placeholder={t("overlays.opacity")}
                        value={overlay.opacity}
                        onCommit={overlays.setOpacity}
                    />
                </div>
            </div>
        </div>
    );
};

interface NumberFieldProps {
    value: number;
    onCommit: (value: number) => void;
    placeholder: string;
    min?: number;
    max?: number;
    /**
     * Whether min/max are enforced, or only offered to the spinner. A stencil
     * may legitimately hang off the canvas edge, so its coordinates are not;
     * an opacity outside 0-100 means nothing, so it is.
     */
    bounded?: boolean;
}

/**
 * A whole-number field showing the store's value until it is typed into.
 *
 * These used to be `defaultValue` fields, and a browser stops honouring a
 * new `defaultValue` once an input has been typed into - so after one edit,
 * switching stencils left the box showing the previous stencil's number, and
 * the next keystroke wrote that number onto the new one. A cleared opacity
 * box also went into the store as `parseInt("")`, NaN, and was persisted.
 * Keyed by stencil at the call site, so a switch also drops any half-typed
 * draft.
 */
function NumberField({
    value,
    onCommit,
    placeholder,
    min,
    max,
    bounded = false,
}: NumberFieldProps) {
    // null while not being edited: render the store, so a drag on the canvas
    // shows up here too.
    const [draft, setDraft] = useState<string | null>(null);
    const bounds: NumericBounds = bounded
        ? { min, max, integer: true }
        : { integer: true };

    return (
        <TextField
            min={min}
            max={max}
            step={1}
            type="number"
            placeholder={placeholder}
            value={draft ?? String(value)}
            onInput={(input) => {
                setDraft(input);

                const valid = draftValue(input, bounds);
                if (valid !== null) onCommit(valid);
            }}
            onBlur={(input) => {
                const settled = settleDraft(input, value, bounds);

                if (settled !== value) onCommit(settled);
                setDraft(null);
            }}
        />
    );
}
