import { useEffect, useState } from "preact/hooks";
import { Button, Icon, TextField } from "@components";
import { useInfoStore, useOverlayStore } from "@stores";
import { useTranslation } from "@hooks";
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

    useEffect(() => {
        setPrevActive(overlays.current > 0);
        setNextActive(overlays.current + 1 < overlays.overlays.length);
    }, [overlays.current, overlays.overlays.length]);

    function changeCoords(type: "x" | "y", value: string) {
        const newPosition = overlays.overlays[overlays.current].position;

        if (value === "") return;
        newPosition[type] = parseInt(value);

        overlays.setPosition(newPosition);
    }

    function changeOpacity(opacity: string) {
        overlays.setOpacity(parseInt(opacity));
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
                        title={t("Вставить из буфера обмена")}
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
                    title={t("Удалить трафарет (удерживайте — удалить все)")}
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
                    <p class={styles.groupTitle}>{t("Координаты")}</p>
                    <div class={styles.coordinates}>
                        <TextField
                            max={info.info?.canvas.width}
                            type="number"
                            placeholder={t("X координата")}
                            defaultValue={overlays.overlays[
                                overlays.current
                            ].position.x.toString()}
                            onInput={(input) => changeCoords("x", input)}
                        />
                        <TextField
                            max={info.info?.canvas.height}
                            type="number"
                            placeholder={t("Y координата")}
                            defaultValue={overlays.overlays[
                                overlays.current
                            ].position.y.toString()}
                            onInput={(input) => changeCoords("y", input)}
                        />
                    </div>
                </div>
                <div class={styles.group}>
                    <p class={styles.groupTitle}>{t("Прозрачность")}</p>
                    <TextField
                        min={0}
                        max={100}
                        type="number"
                        placeholder={t("Прозрачность")}
                        defaultValue={overlays.overlays[
                            overlays.current
                        ].opacity.toString()}
                        onInput={changeOpacity}
                    />
                </div>
            </div>
        </div>
    );
};
