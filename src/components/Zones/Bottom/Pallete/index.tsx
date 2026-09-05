import { useEffect, useMemo, useState } from "preact/hooks";
import {
    ColorCreate,
    ColorDelete,
    ColorPick,
    ProfilePick,
    ColorSelect,
} from "./Color";
import { PaletteGroup } from "./Group";
import { ColorChannels } from "./Channels";
import { activeColor, useModesStore, usePaletteStore } from "@stores";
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
     * The season's own colors, when it restricts them.
     *
     * They replace the personal palette rather than sitting next to it. A
     * player's saved colors are theirs across seasons and nothing here throws
     * them away - they come back the moment a season stops restricting - but
     * showing both would be a row of swatches that cannot be placed beside a
     * row that can, with only a refusal to tell them apart.
     */
    const allowed = modes.allowedColors();
    const seasonColors = useMemo(
        () => allowed?.map((color) => new AppColor(color)) ?? null,
        [allowed?.join(",")],
    );

    /**
     * Keeps the season layer pointed at something placeable.
     *
     * The player's own selection is never written: it is persisted and it
     * outlives the season, so a rule that lasts a fortnight has no business
     * editing it. When the restriction lifts the layer is dropped and their
     * choice is simply there again, because nothing overwrote it.
     *
     * Their color is preferred while the season happens to allow it, so a
     * player who already paints in one of the season's colors never notices
     * there was a layer at all.
     */
    useEffect(() => {
        if (!allowed?.length) {
            if (modes.seasonColor !== null) modes.setSeasonColor(null);
            return;
        }

        /* Re-checked against the current set rather than trusted: a mode
         * switched on mid-season can narrow it under a color already
         * chosen. */
        if (modes.seasonColor !== null && allowed.includes(modes.seasonColor))
            return;

        const own = palette.selected.toNumber();
        modes.setSeasonColor(allowed.includes(own) ? own : allowed[0]!);
    }, [allowed?.join(","), palette.selected, modes.seasonColor]);

    const colors = seasonColors ?? palette.colors;
    const selected = seasonColors ? activeColor() : palette.selected;
    const select = seasonColors
        ? (color: AppColor) => modes.setSeasonColor(color.toNumber())
        : palette.setCurrentColor;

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
            title={seasonColors ? t("palette.the_seasons_palette") : undefined}
        >
            {!hideRestOfBar && (
                <>
                    <PaletteGroup scrollable>
                        {/* Keyed by the color itself: without one the list is
                            matched by position, so removing a swatch from the
                            middle re-labels every swatch after it rather than
                            dropping the one that went. */}
                        {colors.map((color) => (
                            <ColorSelect
                                key={color.toHex()}
                                color={color}
                                selected={selected}
                                onSelect={select}
                            />
                        ))}
                    </PaletteGroup>
                    <hr className={styles.hr} />
                    {/* Hidden under a season that decides the colours, for the
                        same reason "add colour" is: a slider that can only land
                        on a colour the server refuses is worse than no slider.
                        The swatch row above is the whole choice there. */}
                    {!seasonColors && (
                        <>
                            <ColorChannels
                                color={palette.selected}
                                onChange={palette.setCurrentColor}
                            />
                            <hr className={styles.hr} />
                        </>
                    )}
                </>
            )}
            <PaletteGroup spaced>
                {/* Adding and removing colors is meaningless while the season
                    decides them, and a button that silently does nothing is
                    worse than one that is not there. Picking from the canvas
                    stays: a pick that lands on something a mode painted snaps
                    to the nearest color the season does allow. */}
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
