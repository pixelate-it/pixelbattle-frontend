import { OverlayViewMode, useOverlayStore } from "@stores";
import { Button, WindowBox } from "@components";
import { useTranslation } from "@hooks";
import { ImageSelect } from "./ImageSelect";
import { OverlayTransform } from "./OverlayTransform";
import styles from "./index.module.css";

interface OverlaysProps {
    onToggle?: (opened: boolean) => void;
}

export const Overlays = ({ onToggle }: OverlaysProps) => {
    const overlays = useOverlayStore();
    const { t } = useTranslation();
    return (
        <WindowBox title={t("overlays.overlays")} onToggle={onToggle}>
            {overlays.current !== -1 ? (
                <>
                    <OverlayTransform />
                    <div className={styles.group}>
                        <Button onClick={overlays.nextMode}>
                            {overlays.viewMode === OverlayViewMode.Single
                                ? t("overlays.single_overlay_mode")
                                : overlays.viewMode === OverlayViewMode.All
                                  ? t("overlays.all_overlays_mode")
                                  : t("overlays.overlays_hidden")}
                        </Button>
                    </div>
                </>
            ) : (
                <ImageSelect />
            )}
        </WindowBox>
    );
};
