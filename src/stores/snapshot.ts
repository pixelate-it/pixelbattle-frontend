import { Point, type Size } from "pixi.js";
import { create } from "zustand";
import { usePlaceStore } from "./place";
import { useNotificationsStore } from "./notifications";
import {
    ClientNotificationMap,
    canvasCorner,
    clampSnapshotScale,
    fromRender,
} from "@utils";
import type { NotificationsState } from "./notifications";
import { AppFetch } from "@classes";
import { config } from "@config";
import { useProfileStore } from "./profile";
import { useInfoStore } from "./info";

/**
 * The multiplier a render may actually use, telling the user when it had to
 * come down.
 *
 * The guard lives here, next to the allocation, rather than only in the field
 * that sets the multiplier: the multiplier lasts for the life of the page
 * while its ceiling is recomputed per selection, so a value that was legal for
 * a small detail is still sitting there when the whole canvas is selected
 * next. Unclamped that asks for a canvas no browser will allocate, and the
 * snapshot comes out empty with nothing said about it.
 */
function safeScaleFor(
    requested: number,
    size: Size,
    addNotification: NotificationsState["addNotification"],
): number {
    const safe = clampSnapshotScale(requested, size);

    if (safe !== requested) {
        useSnapshotStore.setState({ scale: safe });
        addNotification({
            ...ClientNotificationMap.SnapshotScaleClamped,
            type: "error",
        });
    }

    return safe;
}

export type SnapshotStep =
    "disabled" | "first_capture" | "capturing" | "saving";

export interface SnapshotState {
    currentStep: SnapshotStep;
    selection: {
        pos: Point;
        size: Size;
    };
    firstCapturing: {
        pos: Point;
        size: Size;
    };

    isEmpty: boolean;
    scale: number;

    uiToggle: () => void;

    setStep: (step: SnapshotStep) => void;
    setEmpty: (isEmpty: boolean) => void;
    setScale: (scale: number) => void;
    setSelectionPos: (pos: Point) => void;
    setSelectionSize: (size: Size) => void;

    setCapturingPos: (pos: Point) => void;
    setCapturingSize: (size: Size) => void;

    resizeToFullPlace: () => void;

    toPreview: () => string;
    toClipboard: () => Promise<void>;
    toFile: () => Promise<void>;
    toAvatar: () => Promise<void>;
}

export const useSnapshotStore = create<SnapshotState>((set, get) => ({
    currentStep: "disabled",
    selection: {
        pos: new Point(),
        size: {
            width: 0,
            height: 0,
        },
    },
    firstCapturing: {
        pos: new Point(),
        size: {
            width: 0,
            height: 0,
        },
    },
    isEmpty: true,
    scale: 1,

    uiToggle() {
        const { currentStep } = get();

        const clear = () => {
            set({
                selection: {
                    pos: new Point(0, 0),
                    size: {
                        width: 0,
                        height: 0,
                    },
                },
                firstCapturing: {
                    pos: new Point(0, 0),
                    size: {
                        width: 0,
                        height: 0,
                    },
                },
            });
        };

        if (currentStep === "disabled") {
            clear();
            set({
                currentStep: "first_capture",
            });
        }
        if (currentStep === "first_capture") {
            set({
                currentStep: "disabled",
            });
        }
        if (currentStep === "capturing")
            set({
                currentStep: "saving",
            });
        if (currentStep === "saving")
            set({
                currentStep: "disabled",
            });
    },

    setEmpty(isEmpty) {
        set({ isEmpty });
    },
    setStep(currentStep) {
        set({ currentStep });
    },
    /* The scale used to be assigned straight onto the state object from the
     * component. Reads through get() happened to see it, but no subscriber was
     * ever notified, so nothing re-rendered on a change. */
    setScale(scale) {
        set({ scale });
    },

    setSelectionPos(pos) {
        const { selection } = get();
        set({
            selection: {
                ...selection,
                pos,
            },
        });
    },
    setSelectionSize(size) {
        const { selection } = get();
        set({
            selection: {
                ...selection,
                size,
            },
        });
    },

    setCapturingPos(pos) {
        const { firstCapturing } = get();
        set({
            firstCapturing: {
                ...firstCapturing,
                pos,
            },
        });
    },
    setCapturingSize(size) {
        const { firstCapturing } = get();
        set({
            firstCapturing: {
                ...firstCapturing,
                size,
            },
        });
    },

    resizeToFullPlace() {
        const { setSelectionSize, setSelectionPos, setEmpty, setStep } = get();
        const image = usePlaceStore.getState().image;
        if (!image) return;

        setSelectionSize({
            width: image.size.x,
            height: image.size.y,
        });
        setSelectionPos(new Point(0, 0));
        setEmpty(false);
        setStep("saving");
    },

    toPreview() {
        const image = usePlaceStore.getState().image;
        const { selection } = get();

        const { pos: position, size } = selection;

        const upscale = Math.min(
            100 / Math.max(size.width, 1),
            100 / Math.max(size.height, 1),
        );

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d")!;

        canvas.width = size.width * upscale;
        canvas.height = size.height * upscale;

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
            image!.canvas,
            position.x,
            position.y,
            size.width,
            size.height,
            0,
            0,
            size.width * upscale,
            size.height * upscale,
        );

        return canvas.toDataURL();
    },
    async toClipboard() {
        const image = usePlaceStore.getState().image;
        const { selection, scale: requested } = get();
        const { addNotification } = useNotificationsStore.getState();

        if (requested <= 0) {
            addNotification({
                ...ClientNotificationMap.SnapshotNegativeScale,
                type: "error",
            });
            return;
        }

        const { pos: position, size } = selection;

        if (!image) return;

        const scale = safeScaleFor(requested, size, addNotification);

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d")!;

        canvas.width = size.width * scale;
        canvas.height = size.height * scale;

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
            image.canvas,
            position.x,
            position.y,
            size.width,
            size.height,
            0,
            0,
            size.width * scale,
            size.height * scale,
        );

        canvas.toBlob(async (blob) => {
            try {
                // @ts-ignore
                const clbEl = new ClipboardItem({ "image/png": blob });
                await navigator.clipboard.write([clbEl]);
                addNotification({
                    ...ClientNotificationMap.SnapshotSuccess,
                    type: "success",
                });
            } catch {
                addNotification({
                    ...ClientNotificationMap.SnapshotFailed,
                    type: "error",
                });
            }
        });
    },
    async toFile() {
        const image = usePlaceStore.getState().image;
        const { selection, scale: requested } = get();

        const { pos: position, size } = selection;

        const { addNotification } = useNotificationsStore.getState();

        if (requested <= 0) {
            addNotification({
                ...ClientNotificationMap.SnapshotNegativeScale,
                type: "error",
            });
            return;
        }

        if (!image) return;

        const scale = safeScaleFor(requested, size, addNotification);

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d")!;

        canvas.width = size.width * scale;
        canvas.height = size.height * scale;

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
            image.canvas,
            position.x,
            position.y,
            size.width,
            size.height,
            0,
            0,
            size.width * scale,
            size.height * scale,
        );

        const dataURL = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = dataURL;
        link.download = `pixelbattle_snapshot_${position.x}_${position.y}_${size.width}_${size.height}.png`;
        link.click();
    },
    async toAvatar() {
        const {
            selection: { pos, size },
        } = get();
        const { addNotification } = useNotificationsStore.getState();

        if (size.width !== size.height) {
            return addNotification({
                ...ClientNotificationMap.SnapshotAvatarWrongShape,
                type: "error",
            });
        }

        /* Checked here as well as by the backend, which answers a too-small
         * crop with a 400 the player can do nothing with - and one whose copy
         * they only ever saw as "Unknown error" over an English sentence. */
        if (size.width < config.snapshot.avatarMinSize) {
            return addNotification({
                ...ClientNotificationMap.SnapshotAvatarTooSmall,
                vars: { size: config.snapshot.avatarMinSize },
                type: "error",
            });
        }

        /* The selection is a rectangle on the image; the API names a
         * rectangle on the canvas. The same conversion the socket path does,
         * and for the same reason: a season expanded left or up draws the
         * pixel at (0, 0) somewhere in the middle of its own image. */
        const corner = canvasCorner(useInfoStore.getState().info?.canvas);
        const start = fromRender(pos, corner);

        AppFetch.patchProfile({
            avatar: {
                startX: start.x,
                startY: start.y,
                endX: start.x + size.width,
                endY: start.y + size.height,
            },
        }).then((user) => {
            addNotification({
                ...ClientNotificationMap.SnapshotAvatarSuccess,
                type: "success",
            });
            useProfileStore.setState({ user });
        });
    },
}));
