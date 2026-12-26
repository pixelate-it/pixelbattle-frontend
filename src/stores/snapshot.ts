import { Point, type Size } from "@classes/Point";
import { create } from "zustand";
import { usePlaceStore } from "./place";
import { useNotificationsStore } from "./notifications";
import {
    ClientNotificationMap,
    ServerNotificationMap,
    clampSnapshotScale,
    fromRender,
} from "@utils";
import type { NotificationsState } from "./notifications";
import { AppFetch } from "@classes/AppFetch";
import type { AppColor } from "@classes/AppColor";
import type { AppImage } from "@classes/AppImage";
import { config } from "@config";
import { useProfileStore } from "./profile";
/* The corner of what is on screen, not the live one: the selection is made
 * over the displayed image, which in time travel is a frame with a corner of
 * its own - and a moderator's fill from it would land offset by however far
 * the canvas has moved since. */
import { displayedCorner } from "./timetravel";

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

/**
 * Crops `image`'s canvas to `position`/`size` and draws it into a fresh
 * canvas scaled by `scale` - the "make a canvas, disable smoothing, draw the
 * crop" mechanics `toPreview`, `toClipboard` and `toFile` each need, factored
 * out once they'd already drifted into near-identical copies (`toPreview`
 * didn't share the other two's scale clamping, since it never called through
 * this shared code to begin with). Each caller keeps its own scale
 * calculation - only the canvas mechanics are common.
 */
function renderSelection(
    image: AppImage,
    position: Point,
    size: Size,
    scale: number,
): HTMLCanvasElement {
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

    return canvas;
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
    toFill: (color: AppColor) => Promise<void>;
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

        // Same guard as toClipboard/toFile below - image!  crashed instead
        // of no-opping on the one call path that never checked, since the
        // preview is normally requested only once a selection already
        // exists (which implies an image already loaded it from).
        if (!image) return "";

        const { pos: position, size } = selection;

        const upscale = Math.min(
            100 / Math.max(size.width, 1),
            100 / Math.max(size.height, 1),
        );

        return renderSelection(image, position, size, upscale).toDataURL();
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
        const canvas = renderSelection(image, position, size, scale);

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
        const canvas = renderSelection(image, position, size, scale);

        /* The filename should name the region on the canvas, not on the
         * image - see toAvatar/toFill, which convert the same `pos` for the
         * same reason. Left as a render coordinate, the name silently stops
         * matching its own capture after any expansion that moves the corner. */
        const corner = displayedCorner();
        const start = fromRender(position, corner);

        const dataURL = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = dataURL;
        link.download = `pixelbattle_snapshot_${start.x}_${start.y}_${size.width}_${size.height}.png`;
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

        if (size.width > config.snapshot.avatarMaxSize) {
            return addNotification({
                ...ClientNotificationMap.SnapshotAvatarTooLarge,
                vars: { size: config.snapshot.avatarMaxSize },
                type: "error",
            });
        }

        /* The selection is a rectangle on the image; the API names a
         * rectangle on the canvas. The same conversion the socket path does,
         * and for the same reason: a season expanded left or up draws the
         * pixel at (0, 0) somewhere in the middle of its own image. */
        const corner = displayedCorner();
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
    /**
     * Fills the selection with `color`, Moderator+ only - see fill.route.ts.
     *
     * The same selection Snapshot already draws and lets a player capture:
     * a second lever on it rather than a second rectangle to drag, which
     * would be two selection tools disagreeing about which one is live. A
     * failed request (the region is too large, or the season has ended)
     * surfaces through AppFetch's own error handling, the same as every
     * other call in this file.
     */
    async toFill(color) {
        const {
            selection: { pos, size },
        } = get();
        const { addNotification } = useNotificationsStore.getState();

        if (!size.width || !size.height) return;

        /* Said before the request, in the words the server would use for
         * it, rather than spent on a refusal. */
        if (size.width * size.height > config.snapshot.maxFillArea)
            return addNotification({
                ...ServerNotificationMap.FillTooLarge,
                type: "error",
            });

        /* The selection is a rectangle on the image; the API names a
         * rectangle on the canvas - see toAvatar. */
        const corner = displayedCorner();
        const start = fromRender(pos, corner);

        await AppFetch.fill({
            startX: start.x,
            startY: start.y,
            endX: start.x + size.width,
            endY: start.y + size.height,
            color: color.toNumber(),
        });

        addNotification({
            ...ClientNotificationMap.FillAreaSuccess,
            type: "success",
        });
    },
}));
