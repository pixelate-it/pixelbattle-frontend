import { Point } from "@classes/Point";
import { usePickerStore } from "@stores";
import { bus } from "@utils/events";

export function openProfilePicker(point: Point): void {
    usePickerStore.getState().disablePickModes();
    bus.emit("ui:profile_pick", point);
}
