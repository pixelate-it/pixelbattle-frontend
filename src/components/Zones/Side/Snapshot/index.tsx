import { useModalStore, useSnapshotStore } from "@stores";
import { WindowBox, Button, ConfirmDialog, TextField } from "@components";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";
import type { Size } from "pixi.js";
import { useMemo } from "preact/hooks";

interface SnapshotProps {
    onToggle?: (opened: boolean) => void;
}

export const Snapshot = ({ onToggle }: SnapshotProps) => {
    const snapshot = useSnapshotStore();
    const modal = useModalStore();
    const { t } = useTranslation();

    // function getMaxSizeForPNG(
    //     size: { x: number; y: number },
    //     maxBytes = 50 * 1024 * 1024
    // ): number {
    //     const bytesPerPixel = 4;
    //     const currentBytes = size.x * size.y * bytesPerPixel;

    //     if (currentBytes <= maxBytes) {
    //         return Math.max(size.x, size.y);
    //     }

    //     const scale = Math.sqrt(maxBytes / currentBytes);

    //     const maxWidth = Math.floor(size.x * scale);
    //     const maxHeight = Math.floor(size.y * scale);

    //     return Math.max(maxWidth, maxHeight);
    // }

    function getSafeScale(
        sourceSize: Size,
        maxBytes = 128 * 1024 * 1024
    ): number {
        const baseBytes = sourceSize.width * sourceSize.height * 4;

        if (baseBytes === 0) return 0;

        const maxScale = Math.sqrt(maxBytes / baseBytes);
        return Math.floor(maxScale * 100) / 100;
    }

    function size(step: string) {
        if (!["first_capture", "capturing"].includes(step)) return;

        return {
            first_capture: `${snapshot.firstCapturing.size.width}x${snapshot.firstCapturing.size.height}`,
            capturing: `${snapshot.selection.size.width}x${snapshot.selection.size.height}`
        }[step];
    }

    const safeScale = useMemo(() => {
        const v = getSafeScale(snapshot.selection.size);
        if (v === 0) return 100;
        return v;
    }, [snapshot.selection]);

    return (
        <WindowBox title={t("Снимок холста")} onToggle={onToggle}>
            <div className={styles.wrapper}>
                <Button onClick={() => void snapshot.uiToggle()}>
                    {snapshot.currentStep === "disabled" &&
                        t("Выделить область")}
                    {snapshot.currentStep === "first_capture" &&
                        t("Закончить выделение")}
                    {snapshot.currentStep === "capturing" &&
                        t("Закончить выделение")}
                    {snapshot.currentStep === "saving" && t("Очистить буфер")}
                </Button>
                {size(snapshot.currentStep)}
                <p class={styles.or}>{t("или")}</p>
                <Button onClick={() => void snapshot.resizeToFullPlace()}>
                    {t("Всего холста")}
                </Button>

                {snapshot.currentStep !== "saving" ? (
                    <></>
                ) : (
                    <>
                        <p class={styles.groupTitle + styles.label}>
                            {t("Превью")}
                        </p>
                        <img src={snapshot.toPreview()} alt="" />
                        <p class={styles.groupTitle + styles.label}>
                            {t("Действия")}
                        </p>
                        <Button onClick={() => void snapshot.toFile()}>
                            {t("Сохранить")}
                        </Button>
                        <Button onClick={() => void snapshot.toClipboard()}>
                            {t("В буфер обмена")}
                        </Button>
                        <Button
                            onClick={() =>
                                modal.open(
                                    "Смена аватара",
                                    <ConfirmDialog
                                        message="Заменить текущую аватарку выделенным снимком? Старая аватарка будет потеряна безвозвратно."
                                        confirmLabel="Установить"
                                        onConfirm={() =>
                                            void snapshot.toAvatar()
                                        }
                                    />
                                )
                            }
                        >
                            {t("На аватарку")}
                        </Button>
                    </>
                )}

                <p class={styles.label}>{t("Множитель масштаба")}</p>
                <TextField
                    placeholder={t("Кратно")}
                    onInput={(ivo: string) => {
                        if (!isNaN(ivo as any)) {
                            const v = Number(ivo);
                            const safe = Math.floor(
                                getSafeScale(snapshot.selection.size)
                            );
                            snapshot.scale = v > safe ? safe : v;
                        }
                    }}
                    type="number"
                    min={1}
                    max={safeScale}
                    value={snapshot.scale + ""}
                ></TextField>
            </div>
        </WindowBox>
    );
};
