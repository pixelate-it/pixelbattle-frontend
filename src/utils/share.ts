import { bus } from "./events";
import { fromRender, type Coordinate, type Corner } from "./coordinates";
import { readViewParams, viewParamsUrl } from "./viewParams";

/**
 * Puts a link to one pixel on the clipboard, and says so.
 *
 * Shared by the coordinate readout and the keybind, because the interesting
 * part is the same either way and easy to get wrong in only one of them:
 * `render` is where the pixel sits in the image on screen, and a link has to
 * carry the pixel's own coordinate. On a canvas that has been expanded left or
 * up the two are not the same number, and a link built from the wrong one
 * points at whatever happens to be that far into the image next season.
 *
 * Zoom is lifted from the current URL, which the viewport keeps in step, so a
 * link opens at the framing it was shared from.
 */
export async function copyPixelLink(render: Coordinate, corner: Corner) {
    const zoom = readViewParams(window.location.search)?.zoom;
    const point = fromRender(render, corner);

    try {
        await navigator.clipboard.writeText(
            viewParamsUrl({ ...point, zoom }, window.location),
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
