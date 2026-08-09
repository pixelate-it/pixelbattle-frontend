import { AppColor } from "@classes";
import { useModesStore, usePaletteStore, usePickerStore } from "@stores";
import { nearestColor } from "@utils";
import type { PlacePointer } from "./PlacePointer";

export function applyColorPick(pointer: PlacePointer, color: AppColor): void {
    usePickerStore.getState().disablePickModes();

    const allowed = useModesStore.getState().allowedColors();
    /* A season with a palette has colours on its canvas that are not in it -
     * whatever the game modes painted - so a pick can land on something
     * unplaceable. Snapped to the nearest allowed colour rather than refused:
     * the player pressed on a pixel and something was plainly there, and
     * nothing happening reads as the tool being broken. */
    const snapped = allowed && nearestColor(allowed, color);
    const picked =
        snapped === null || snapped === undefined
            ? color
            : new AppColor(snapped);

    pointer.background.tint = picked;
    pointer.border.tint = picked.getReadableColor();

    /* While a season restricts colours the choice lives in the mode layer, not
     * in the player's own palette: their saved colours outlive the season and
     * a pick made under its rules has no business being added to them. */
    if (allowed?.length)
        useModesStore.getState().setSeasonColor(picked.toNumber());
    else usePaletteStore.getState().addAndSelect(picked);
}
