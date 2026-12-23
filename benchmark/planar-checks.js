import { AppColor } from "@classes";
import { Point } from "@classes/Point";
import { AppOverlay } from "@classes/AppOverlay";
import {
    useCooldownStore,
    useOverlayStore,
    usePickerStore,
    useSnapshotStore,
} from "@stores";

export async function checkPlanar(app, canvas, image, stencil, check) {
    const { camera } = app.renderer;
    const pixel = new Point(64, 64);
    const original = image.getPixel(pixel);

    // Check both halves of optimistic painting without a network or an account.
    app.setSquare(pixel, new AppColor(0x55cc88));
    canvas.dispatchEvent(new PointerEvent("pointerleave"));
    await check("optimistic", "85,204,136,255");

    app.revertSquare(pixel, original);
    useCooldownStore.getState().cancel();
    await check("rollback", "255,0,34,255");

    const pointer = (type, x, y, id = 1) => {
        const pos = camera.worldToScreen(x, y);

        canvas.dispatchEvent(
            new PointerEvent(type, {
                pointerType: "touch",
                pointerId: id,
                clientX: pos.x,
                clientY: pos.y,
                buttons: type === "pointerup" ? 0 : 1,
            }),
        );
    };

    const overlay = new AppOverlay(
        stencil,
        "blue",
        pixel.clone(),
        stencil.blob,
    );

    useOverlayStore.setState({ current: 0, overlays: [overlay] });
    await check("stencil at 5.5x", "37,121,192,255");

    useOverlayStore.getState().pickUp(0);
    pointer("pointerdown", 65, 65);
    pointer("pointermove", 68, 71);
    pointer("pointerup", 68, 71);

    if (!overlay.position.equals(new Point(67, 70)))
        throw Error("Stencil dropped at the wrong pixel");

    pointer("pointerdown", 69, 72);
    pointer("pointermove", 71, 74);
    pointer("pointercancel", 71, 74);

    if (!overlay.position.equals(new Point(67, 70)))
        throw Error("Cancelled drag moved stencil");

    useOverlayStore.getState().removeAll();
    canvas.dispatchEvent(new PointerEvent("pointerleave"));
    await check("after drag", "255,0,34,255");

    useSnapshotStore.getState().uiToggle();
    pointer("pointerdown", 64, 64);
    pointer("pointermove", 74, 74);
    pointer("pointerup", 74, 74);

    const state = useSnapshotStore.getState();
    const { pos, size } = state.selection;

    if (!pos.equals(pixel) || size.width !== 10 || size.height !== 10)
        throw Error("Snapshot does not match the gesture");

    const preview = new Image();
    preview.src = state.toPreview();
    await preview.decode();

    const ctx = document.createElement("canvas").getContext("2d");
    ctx.drawImage(preview, 0, 0);

    const first = ctx.getImageData(0, 0, 1, 1).data;
    if (first.join() !== "255,0,34,255")
        throw Error("Snapshot lost the red pixel");

    state.setStep("disabled");

    const zoom = camera.zoom;
    const pinch = () => {
        pointer("pointerdown", 60, 60);
        pointer("pointerdown", 68, 60, 2);
        pointer("pointermove", 72, 60, 2);
        pointer("pointerup", 72, 60, 2);
        pointer("pointerup", 60, 60);
    };

    usePickerStore.getState().toggle("lock");
    pinch();
    if (camera.zoom !== zoom) throw Error("Pinch ignored lock");

    usePickerStore.getState().toggle("lock");
    pinch();
    if (camera.zoom <= zoom) throw Error("Pinch did not zoom");
}
