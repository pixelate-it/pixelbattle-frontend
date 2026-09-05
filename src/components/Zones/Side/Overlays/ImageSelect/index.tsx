import { useRef, useState } from "preact/hooks";
import { Button } from "@components";
import { useTranslation } from "@hooks";
import { useUploadImage } from "../useUploadImage";
import styles from "./index.module.css";

/* Feature-detected once, not per render: a phone has no paste keybind at
 * all, so this is its only way in, but a browser without the API should not
 * offer a button that can only ever answer with "your browser doesn't
 * support this". */
const canPasteFromClipboard =
    typeof navigator !== "undefined" && Boolean(navigator.clipboard?.read);

export const ImageSelect = () => {
    const { uploadImage, pasteFromClipboard } = useUploadImage();
    const [isHovered, setIsHovered] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { t } = useTranslation();

    function onDrop(event: DragEvent) {
        event.preventDefault();

        unhover(event);
        const files = event.dataTransfer?.files;

        if (files && files.length) {
            uploadImage(files[0]);
        }
    }

    function onInput(event: React.ChangeEvent<HTMLInputElement>) {
        event.preventDefault();

        const files = event.currentTarget.files;

        if (files && files.length) {
            uploadImage(files[0]);
        }
    }

    function hover(event: DragEvent) {
        event.preventDefault();

        setIsHovered(true);
    }

    function unhover(event: DragEvent) {
        event.preventDefault();

        setIsHovered(false);
    }

    return (
        <div
            class={[styles.wrapper, isHovered ? styles.wrapperActive : ""].join(
                " "
            )}
            onDrop={onDrop}
            onDragEnter={hover}
            onDragOver={hover}
            onDragLeave={unhover}
        >
            <p class={styles.label}>{t("overlays.drop_an_image_here")}</p>

            <p class={styles.or}>{t("zones.or")}</p>

            <input
                type="file"
                accept="image/*"
                onInput={onInput}
                ref={fileInputRef}
                class={styles.input}
            />

            <Button onClick={() => fileInputRef.current?.click()}>
                {t("overlays.choose_a_file")}
            </Button>

            {canPasteFromClipboard && (
                <>
                    <p class={styles.or}>{t("zones.or")}</p>

                    <Button onClick={pasteFromClipboard}>
                        {t("overlays.paste_from_clipboard")}
                    </Button>
                </>
            )}
        </div>
    );
};
