import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
    ColorCreate,
    ColorDelete,
    ColorPick,
    ProfilePick,
    ColorSelect,
} from "./Color";
import { PaletteGroup } from "./Group";
import { useModesStore, usePaletteStore } from "@stores";
import { AppColor } from "@classes";
import { useIsMobile, useTranslation } from "@hooks";
import styles from "./index.module.css";

export const Palette = () => {
    const palette = usePaletteStore();
    const modes = useModesStore();
    const isMobile = useIsMobile();
    const { t } = useTranslation();
    const [isPickerOpen, setPickerOpen] = useState(false);

    /**
     * The season's own colours, when it restricts them.
     *
     * They replace the personal palette rather than sitting next to it. A
     * player's saved colours are theirs across seasons and nothing here throws
     * them away - they come back the moment a season stops restricting - but
     * showing both would be a row of swatches that cannot be placed beside a
     * row that can, with only a refusal to tell them apart.
     */
    const allowed = modes.allowedColors();
    const seasonColors = useMemo(
        () => allowed?.map((color) => new AppColor(color)) ?? null,
        [allowed?.join(",")],
    );

    /* The last selection that was actually placeable, so a colour picked off
     * something a mode painted puts the player back where they were rather
     * than at the front of the row. */
    const lastAllowed = useRef<AppColor | null>(null);

    /* A restricted season has to open with something placeable selected. The
     * personal palette is persisted, so without this a player arrives on the
     * colour they left the last season holding and finds out it is not allowed
     * by being refused. */
    useEffect(() => {
        if (!seasonColors?.length) return;

        if (seasonColors.some((color) => color.equals(palette.selected))) {
            lastAllowed.current = palette.selected;
            return;
        }

        const remembered = lastAllowed.current;
        /* Checked against the *current* set, not just remembered: a mode
         * switched on mid-season can narrow it, and reselecting something no
         * longer in it would leave this effect setting the same disallowed
         * colour on every render. */
        const fallback =
            remembered && seasonColors.some((c) => c.equals(remembered))
                ? remembered
                : seasonColors[0]!;

        palette.setCurrentColor(fallback);
    }, [seasonColors, palette.selected]);

    const colors = seasonColors ?? palette.colors;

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
            title={seasonColors ? t("Палитра сезона") : undefined}
        >
            {!hideRestOfBar && (
                <>
                    <PaletteGroup scrollable>
                        {/* Keyed by the colour itself: without one the list is
                            matched by position, so removing a swatch from the
                            middle re-labels every swatch after it rather than
                            dropping the one that went. */}
                        {colors.map((color) => (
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
                {/* Adding and removing colours is meaningless while the season
                    decides them, and a button that silently does nothing is
                    worse than one that is not there. Picking from the canvas
                    stays: everything on a restricted canvas is placeable,
                    except what a mode painted - and that one snaps back. */}
                {!seasonColors && <ColorCreate onToggle={setPickerOpen} />}
                {!hideRestOfBar && (
                    <>
                        <ColorPick />
                        <ProfilePick />
                        {!seasonColors && <ColorDelete />}
                    </>
                )}
            </PaletteGroup>
        </div>
    );
};
