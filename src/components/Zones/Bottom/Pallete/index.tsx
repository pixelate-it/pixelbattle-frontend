import { useState } from "preact/hooks";
import {
    ColorCreate,
    ColorDelete,
    ColorPick,
    ProfilePick,
    ColorSelect,
} from "./Color";
import { PaletteGroup } from "./Group";
import { usePaletteStore } from "@stores";
import { useIsMobile } from "@hooks";
import styles from "./index.module.css";

export const Palette = () => {
    const palette = usePaletteStore();
    const isMobile = useIsMobile();
    const [isPickerOpen, setPickerOpen] = useState(false);

    // On mobile the color-picker popup is a full-width bottom sheet
    // covering the whole bar (see Create/index.css) - the swatches and
    // other icons behind it wouldn't be reachable anyway, and since the
    // popup's own height is just whatever its content needs, a tall
    // stacked palette (many saved colors, --narrow's column layout)
    // could still peek out above it. Removing them outright while it's
    // open sidesteps that instead of chasing an exact height match.
    const hideRestOfBar = isMobile && isPickerOpen;

    return (
        <div
            className={`${styles.palette} ${
                hideRestOfBar ? styles.emptied : ""
            }`}
        >
            {!hideRestOfBar && (
                <>
                    <PaletteGroup scrollable>
                        {/* Keyed by the colour itself: without one the list is
                            matched by position, so removing a swatch from the
                            middle re-labels every swatch after it rather than
                            dropping the one that went. */}
                        {palette.colors.map((color) => (
                            <ColorSelect
                                key={color.toHex()}
                                color={color}
                                selected={palette.selected}
                            />
                        ))}
                    </PaletteGroup>
                    <hr className={styles.hr} />
                </>
            )}
            <PaletteGroup spaced>
                <ColorCreate onToggle={setPickerOpen} />
                {!hideRestOfBar && (
                    <>
                        <ColorPick />
                        <ProfilePick />
                        <ColorDelete />
                    </>
                )}
            </PaletteGroup>
        </div>
    );
};
