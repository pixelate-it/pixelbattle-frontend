import { Point, type Size } from "pixi.js";
import { create } from "zustand";
import { usePlaceStore } from "./place";
import { useNotificationsStore } from "./notifications";
import { ClientNotificationMap } from "@utils";

export type SnapshotStep =
    | "disabled"
    | "first_capture"
    | "capturing"
    | "saving";

function getSafeScale(sourceSize: Size, maxBytes = 128 * 1024 * 1024): number {
    const baseBytes = sourceSize.width * sourceSize.height * 4;

    if (baseBytes === 0) return 0;

    const maxScale = Math.sqrt(maxBytes / baseBytes);
    return Math.floor(maxScale * 100) / 100;
}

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
    setSelectionPos: (pos: Point) => void;
    setSelectionSize: (size: Size) => void;

    setCapturingPos: (pos: Point) => void;
    setCapturingSize: (size: Size) => void;

    resizeToFullPlace: () => void;

    toPreview: () => string;
    toClipboard: () => Promise<void>;
    toFile: () => Promise<void>;
}

export const useSnapshotStore = create<SnapshotState>((set, get) => ({
    currentStep: "disabled",
    selection: {
        pos: new Point(),
        size: {
            width: 0,
            height: 0
        }
    },
    firstCapturing: {
        pos: new Point(),
        size: {
            width: 0,
            height: 0
        }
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
                        height: 0
                    }
                },
                firstCapturing: {
                    pos: new Point(0, 0),
                    size: {
                        width: 0,
                        height: 0
                    }
                }
            });
        };

        if (currentStep === "disabled") {
            clear();
            set({
                currentStep: "first_capture"
            });
        }
        if (currentStep === "first_capture") {
            set({
                currentStep: "disabled"
            });
        }
        if (currentStep === "capturing")
            set({
                currentStep: "saving"
            });
        if (currentStep === "saving")
            set({
                currentStep: "disabled"
            });
    },

    setEmpty(isEmpty) {
        set({ isEmpty });
    },
    setStep(currentStep) {
        set({ currentStep });
    },

    setSelectionPos(pos) {
        const { selection } = get();
        set({
            selection: {
                ...selection,
                pos
            }
        });
    },
    setSelectionSize(size) {
        const { selection } = get();
        set({
            selection: {
                ...selection,
                size
            }
        });
    },

    setCapturingPos(pos) {
        const { firstCapturing } = get();
        set({
            firstCapturing: {
                ...firstCapturing,
                pos
            }
        });
    },
    setCapturingSize(size) {
        const { firstCapturing } = get();
        set({
            firstCapturing: {
                ...firstCapturing,
                size
            }
        });
    },

    resizeToFullPlace() {
        const { setSelectionSize, setSelectionPos, setEmpty, setStep } = get();
        const image = usePlaceStore.getState().image;
        if (!image) return;

        setSelectionSize({
            width: image.size.x,
            height: image.size.y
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
            100 / Math.max(size.height, 1)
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
            size.height * upscale
        );

        return canvas.toDataURL();
    },
    async toClipboard() {
        const image = usePlaceStore.getState().image;
        const { selection, scale } = get();
        const { addNotification } = useNotificationsStore.getState();

        if (scale <= 0) {
            addNotification({
                ...ClientNotificationMap.SnapshotWrongArgs,
                type: "error"
            });
            return;
        }

        const { pos: position, size } = selection;

        if (!image) return;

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
            size.height * scale
        );

        canvas.toBlob(async (blob) => {
            try {
                // @ts-ignore
                const clbEl = new ClipboardItem({ "image/png": blob });
                await navigator.clipboard.write([clbEl]);
                addNotification({
                    ...ClientNotificationMap.SnapshotSuccess,
                    type: "success"
                });
            } catch {
                addNotification({
                    ...ClientNotificationMap.SnapshotFailed,
                    type: "error"
                });
            }
        });
    },
    async toFile() {
        const image = usePlaceStore.getState().image;
        const { selection, scale } = get();

        const { pos: position, size } = selection;

        const { addNotification } = useNotificationsStore.getState();

        if (scale <= 0) {
            addNotification({
                ...ClientNotificationMap.SnapshotWrongArgs,
                type: "error"
            });
            return;
        }

        if (!image) return;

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
            size.height * scale
        );

        const dataURL = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = dataURL;
        link.download = `pixelbattle_snapshot_${position.x}_${position.y}_${size.width}_${size.height}.png`;
        link.click();
    }
}));
