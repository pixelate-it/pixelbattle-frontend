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

    await copyText(
        viewParamsUrl({ ...point, zoom }, window.location),
        "Ссылка скопирована",
        "Она откроет холст на этом пикселе",
    );
}

/**
 * Puts arbitrary text on the clipboard, and says so - the mechanics
 * `copyPixelLink` above wraps around a pixel link specifically, generalised
 * so a caller with its own copyable value (a user id, say) doesn't have to
 * reimplement the try/catch and the two notify shapes by hand.
 */
export async function copyText(value: string, title: string, message: string) {
    try {
        await navigator.clipboard.writeText(value);

        bus.emit("ui:notify", { type: "success", title, message });
    } catch {
        bus.emit("ui:notify", {
            type: "error",
            title: "Не удалось скопировать",
            message: "Ваш браузер не поддерживает работу c буфером обмена",
        });
    }
}
