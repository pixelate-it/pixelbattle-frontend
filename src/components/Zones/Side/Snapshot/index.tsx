import {
    activeColor,
    useModalStore,
    usePaletteStore,
    useProfileStore,
    useSnapshotStore,
} from "@stores";
import { WindowBox, Button, ConfirmDialog, TextField } from "@components";
import { useTranslation } from "@hooks";
import { draftValue, safeSnapshotScale, settleDraft } from "@utils";
import { UserRole } from "@interfaces";
import styles from "./index.module.css";
import { useEffect, useMemo, useState } from "preact/hooks";

interface SnapshotProps {
    onToggle?: (opened: boolean) => void;
}

export const Snapshot = ({ onToggle }: SnapshotProps) => {
    const snapshot = useSnapshotStore();
    const modal = useModalStore();
    const { user } = useProfileStore();
    const { t } = useTranslation();

    /* Subscribed to for the re-render alone - activeColor() itself reads
       straight from the stores, but nothing re-renders this component when
       either one changes unless something here is. Same pattern Pallete
       already uses for the same reason. */
    usePaletteStore();
    const fillColor = activeColor();

    function size(step: string) {
        if (!["first_capture", "capturing"].includes(step)) return;

        return {
            first_capture: `${snapshot.firstCapturing.size.width}x${snapshot.firstCapturing.size.height}`,
            capturing: `${snapshot.selection.size.width}x${snapshot.selection.size.height}`,
        }[step];
    }

    const safeScale = useMemo(() => {
        const v = safeSnapshotScale(snapshot.selection.size);
        if (v === 0) return 100;
        return v;
    }, [snapshot.selection]);

    /* What the box may settle on. Whole numbers only, and kept at 1 or more so
     * a selection too large to upscale still leaves a usable field rather than
     * a range no number satisfies.
     *
     * A whole multiplier is what the snapshot is actually rendered at: the
     * canvas it draws into is `width * scale` wide, so a x2.5 asks the browser
     * for half a pixel, gets a whole one, and every pixel of the result lands
     * off the grid - the snapshot comes out looking shifted. */
    const scaleBounds = useMemo(
        () => ({
            min: 1,
            max: Math.max(1, Math.floor(safeScale)),
            integer: true,
        }),
        [safeScale],
    );

    /* Typed into, so it renders from a draft rather than from the store - a
     * bounded value fed back into a field mid-edit leaves only the bounds
     * reachable (see @utils' numericField). */
    const [scaleDraft, setScaleDraft] = useState(String(snapshot.scale));

    /* Selecting a larger region lowers the ceiling under a multiplier that was
     * legal for the last one. The store clamps before it renders anything, so
     * this is about the field agreeing with what will happen rather than about
     * safety - a box still advertising x579 is a promise nothing will keep.
     * Downwards only: a bigger ceiling is not a reason to touch what is set. */
    useEffect(() => {
        if (snapshot.scale <= scaleBounds.max) return;

        snapshot.setScale(scaleBounds.max);
        setScaleDraft(String(scaleBounds.max));
    }, [scaleBounds.max]);

    return (
        <WindowBox title={t("snapshot.canvas_snapshot")} onToggle={onToggle}>
            <div className={styles.wrapper}>
                <div className={styles.toggle}>
                    <Button onClick={() => void snapshot.uiToggle()}>
                        {snapshot.currentStep === "disabled" &&
                            t("snapshot.select_area")}
                        {snapshot.currentStep === "first_capture" &&
                            t("snapshot.finish_selection")}
                        {snapshot.currentStep === "capturing" &&
                            t("snapshot.finish_selection")}
                        {snapshot.currentStep === "saving" &&
                            t("snapshot.clear_buffer")}
                    </Button>
                </div>
                {size(snapshot.currentStep)}
                <p class={styles.or}>{t("zones.or")}</p>
                <Button onClick={() => void snapshot.resizeToFullPlace()}>
                    {t("snapshot.whole_canvas")}
                </Button>

                {snapshot.currentStep !== "saving" ? (
                    <></>
                ) : (
                    <>
                        <p class={styles.groupTitle + styles.label}>
                            {t("snapshot.preview")}
                        </p>
                        <img src={snapshot.toPreview()} alt="" />
                        <p class={styles.groupTitle + styles.label}>
                            {t("snapshot.actions")}
                        </p>
                        <Button onClick={() => void snapshot.toFile()}>
                            {t("common.save")}
                        </Button>
                        <Button onClick={() => void snapshot.toClipboard()}>
                            {t("snapshot.copy_to_clipboard")}
                        </Button>
                        <Button
                            onClick={() =>
                                modal.open(
                                    "snapshot.change_avatar",
                                    <ConfirmDialog
                                        message="snapshot.replace_your_current_avatar_with_this_snapshot_the"
                                        confirmLabel="snapshot.set"
                                        onConfirm={() =>
                                            void snapshot.toAvatar()
                                        }
                                    />,
                                )
                            }
                        >
                            {t("snapshot.set_as_avatar")}
                        </Button>
                        {/* Moderator+ only, same gate the rest of the app
                            reads user.role against - see fill.route.ts. */}
                        {user && user.role >= UserRole.Moderator && (
                            <Button
                                type="danger"
                                onClick={() => {
                                    modal.open(
                                        "snapshot.fill_area",
                                        <div className={styles.fillConfirm}>
                                            {/* The color a fill will
                                                actually use - the palette's
                                                own selection, same as a
                                                placement's - shown here
                                                rather than only named in the
                                                text, since a hex code alone
                                                is not something most people
                                                can picture. */}
                                            <div
                                                className={styles.fillPreview}
                                            >
                                                <div
                                                    className={
                                                        styles.fillSwatch
                                                    }
                                                    style={{
                                                        "--fill-color":
                                                            fillColor.toHex(),
                                                    }}
                                                />
                                                <span>
                                                    {fillColor.toHex()}
                                                </span>
                                            </div>
                                            <ConfirmDialog
                                                message="snapshot.fill_the_selected_area_with_this_color_the_pixels"
                                                confirmLabel="snapshot.fill"
                                                onConfirm={() =>
                                                    void snapshot.toFill(
                                                        fillColor,
                                                    )
                                                }
                                            />
                                        </div>,
                                    );
                                }}
                            >
                                {t("snapshot.fill_area_2")}
                            </Button>
                        )}
                    </>
                )}

                <p class={styles.label}>{t("snapshot.scale_multiplier")}</p>
                <TextField
                    placeholder={t("snapshot.multiplier")}
                    onInput={(value: string) => {
                        setScaleDraft(value);

                        const valid = draftValue(value, scaleBounds);
                        if (valid !== null) snapshot.setScale(valid);
                    }}
                    onBlur={(value: string) => {
                        const settled = settleDraft(
                            value,
                            snapshot.scale,
                            scaleBounds,
                        );

                        snapshot.setScale(settled);
                        setScaleDraft(String(settled));
                    }}
                    type="number"
                    min={scaleBounds.min}
                    max={scaleBounds.max}
                    step={1}
                    value={scaleDraft}
                ></TextField>
            </div>
        </WindowBox>
    );
};
