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
        <WindowBox title={t("Трафареты")} onToggle={onToggle}>
            {overlays.current !== -1 ? (
                <>
                    <OverlayTransform />
                    <div className={styles.group}>
                        <Button onClick={overlays.nextMode}>
                            {overlays.viewMode === OverlayViewMode.Single
                                ? t("Режим одного трафарета")
                                : overlays.viewMode === OverlayViewMode.All
                                  ? t("Режим всех трафаретов")
                                  : t("Трафареты скрыты")}
                        </Button>
                    </div>
                </>
            ) : (
                <ImageSelect />
            )}
        </WindowBox>
    );
};
