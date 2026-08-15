import { Point } from "pixi.js";
import { useEffect, useState } from "preact/hooks";
import { AppImage } from "@classes";
import {
    useInfoStore,
    useNotificationsStore,
    useOverlayStore,
    usePlaceStore,
} from "@stores";
import { canvasCorner, fromRender } from "@utils";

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
                title: "Слишком большое изображение",
                message: "Размер изображения больше игрового поля",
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

    function addImage() {
        fileInput?.click();
    }

    return { addImage, uploadImage };
};
