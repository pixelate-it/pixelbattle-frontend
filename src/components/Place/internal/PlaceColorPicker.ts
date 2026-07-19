import type { AppColor } from "@classes";
import { usePaletteStore, usePickerStore } from "@stores";
import type { PlacePointer } from "./PlacePointer";

export function applyColorPick(pointer: PlacePointer, color: AppColor): void {
    usePickerStore.getState().disablePickModes();

    pointer.background.tint = color;
    pointer.border.tint = color.getReadableColor();

    usePaletteStore.getState().addAndSelect(color);
}
