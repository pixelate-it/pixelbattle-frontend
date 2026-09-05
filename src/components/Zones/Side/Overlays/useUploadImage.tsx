import { Point } from "pixi.js";
import { useEffect, useState } from "preact/hooks";
import { AppImage } from "@classes";
import {
    useInfoStore,
    useNotificationsStore,
    useOverlayStore,
    usePlaceStore,
} from "@stores";
import { canvasCorner, fromRender, isTypingTarget } from "@utils";

export const useUploadImage = () => {
    const [fileInput, setFileInput] = useState<HTMLInputElement>();

    const overlays = useOverlayStore();
    const notifications = useNotificationsStore();

    async function uploadImage(image: File) {
        const decodedImage = await AppImage.fromBlob(image);

        const place = usePlaceStore.getState().image!.size;

        const isBiggerThatCanvas =
            place.x < decodedImage.size.x || place.y < decodedImage.size.y;

        if (isBiggerThatCanvas) {
            notifications.addNotification({
                title: "overlays.image_too_large",
                message: "overlays.the_image_is_larger_than_the_game_field",
                type: "error",
            });

            return;
        }

        /* A fresh stencil lands on the canvas' top-left corner - (0, 0) of
         * the image - but the store keeps positions as pixel coordinates, and
         * on a canvas expanded left or up that corner is not the origin. */
        const start = fromRender(
            { x: 0, y: 0 },
            canvasCorner(useInfoStore.getState().info?.canvas),
        );

        overlays.addImage(
            decodedImage,
            image.name,
            new Point(start.x, start.y),
        );
    }

    useEffect(() => {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.oninput = (event: Event) => {
            const files = (event.currentTarget! as HTMLInputElement).files;
            if (files && files.length) {
                uploadImage(files[0]);
            }
        };
        setFileInput(fileInput);
    }, []);

    /* Global, not scoped to the panel: the panel's own drop zone is only in
     * the DOM while it is the empty state, and a player who already has a
     * stencil out still wants Ctrl+V to add another one without hunting for
     * the folder icon first. Skipped over a text field so pasting a copied
     * screenshot while naming a tag doesn't silently plant a stencil instead
     * of doing nothing, which is what a field with no text on the clipboard
     * would otherwise do. */
    useEffect(() => {
        function onPaste(event: ClipboardEvent) {
            const target = event.target;
            if (target instanceof HTMLElement && isTypingTarget(target)) {
                return;
            }

            const items = event.clipboardData?.items;
            if (!items) return;

            for (const item of items) {
                if (!item.type.startsWith("image/")) continue;

                const file = item.getAsFile();
                if (!file) continue;

                event.preventDefault();
                void uploadImage(file);
                break;
            }
        }

        window.addEventListener("paste", onPaste);
        return () => window.removeEventListener("paste", onPaste);
    }, []);

    function addImage() {
        fileInput?.click();
    }

    /* The button this backs exists for the case Ctrl+V can't reach at all:
     * a phone has no paste keybind to press, only a system clipboard that
     * holds a screenshot or a copied image the same way. Async Clipboard
     * `read()` is the one API that can reach it from a click instead of a
     * keystroke. */
    async function pasteFromClipboard() {
        if (!navigator.clipboard?.read) {
            notifications.addNotification({
                title: "overlays.couldnt_paste_the_image",
                message: "overlays.your_browser_doesnt_support_this",
                type: "error",
            });
            return;
        }

        let items: ClipboardItem[];
        try {
            items = await navigator.clipboard.read();
        } catch {
            notifications.addNotification({
                title: "overlays.couldnt_paste_the_image",
                message: "overlays.allow_clipboard_access_and_try_again",
                type: "error",
            });
            return;
        }

        for (const item of items) {
            const type = item.types.find((type) => type.startsWith("image/"));
            if (!type) continue;

            const blob = await item.getType(type);
            const extension = type.split("/")[1] || "png";
            void uploadImage(new File([blob], `clipboard.${extension}`, { type }));
            return;
        }

        notifications.addNotification({
            title: "overlays.theres_no_image_on_the_clipboard",
            message: "overlays.copy_an_image_and_try_again",
            type: "error",
        });
    }

    return { addImage, pasteFromClipboard, uploadImage };
};
