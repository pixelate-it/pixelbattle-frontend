import { bus } from "./events";
import { toCanonical, type Coordinate, type Origin } from "./canonical";
import { readViewParams, viewParamsUrl } from "./viewParams";

/**
 * Puts a link to one pixel on the clipboard, and says so.
 *
 * Shared by the coordinate readout and the keybind, because the interesting
 * part is the same either way and easy to get wrong in only one of them: the
 * link has to name the pixel *canonically*. `point` is where it sits on the
 * canvas right now, and an expansion moves every one of those - a link built
 * from the local coordinate quietly re-points at whatever slid into that slot.
 *
 * Zoom is lifted from the current URL, which the viewport keeps in step, so a
 * link opens at the framing it was shared from.
 */
export async function copyPixelLink(point: Coordinate, origin: Origin) {
    const zoom = readViewParams(window.location.search)?.zoom;
    const canonical = toCanonical(point, origin);

    try {
        await navigator.clipboard.writeText(
            viewParamsUrl({ ...canonical, zoom }, window.location),
        );

        bus.emit("ui:notify", {
            type: "success",
            title: "Ссылка скопирована",
            message: "Она откроет холст на этом пикселе",
        });
    } catch {
        bus.emit("ui:notify", {
            type: "error",
            title: "Не удалось скопировать",
            message: "Ваш браузер не поддерживает работу c буфером обмена",
        });
    }
}
