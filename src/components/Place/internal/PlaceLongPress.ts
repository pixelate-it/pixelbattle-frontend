import type { Viewport } from "pixi-viewport";
import { Container, FederatedPointerEvent, Point } from "pixi.js";
import {
    usePickerStore,
    usePlaceStore,
    useSettingsStore,
    useSnapshotStore
} from "@stores";
import { isOutsideCanvas } from "./canvasBounds";
import { PlaceOverlay } from "./PlaceOverlay";

export class PlaceLongPress {
    private timerId = -1;
    private origin = new Point(-1, -1);
    private point = new Point(-1, -1);
    private _triggered = false;

    constructor(
        private viewport: Viewport,
        private target: Container,
        private onTrigger: (point: Point) => void
    ) {
        this.viewport.on("pointerdown", this.onStart, this);
        this.viewport.on("pointermove", this.onMove, this);
        this.viewport.on("pointerup", this.onEnd, this);
        this.viewport.on("pointerupoutside", this.onEnd, this);
        this.viewport.on("pointercancel", this.onEnd, this);
    }

    public get triggered() {
        return this._triggered;
    }

    public consumeTriggered() {
        this._triggered = false;
    }

    private onStart(event: FederatedPointerEvent) {
        if (event.pointerType !== "touch") return;

        const settings = useSettingsStore.getState();
        if (!settings.longPressPicker.enabled) return;

        const picker = usePickerStore.getState();
        if (picker.isEnabled.color || picker.isEnabled.profile) return;

        /* A stencil in reach of the pointer answers a hold itself (pick it up
         * to move it) - this event still bubbles here from it, now that a
         * plain press on one no longer stops propagation (see PlaceOverlay's
         * onDragStart). Arming the eyedropper on top of that raced the two:
         * a touch hold on a stencil fired the eyedropper at its own (shorter)
         * delay and picked the stencil up at overlayPress, from one press. */
        let node: Container | null = event.target as Container | null;
        while (node) {
            if (node instanceof PlaceOverlay) return;
            node = node.parent;
        }

        const snapshotStep = useSnapshotStore.getState().currentStep;
        if (snapshotStep === "first_capture" || snapshotStep === "capturing")
            return;

        const position = event.getLocalPosition(this.target);

        this.origin = event.global.clone();
        this.point = new Point(Math.floor(position.x), Math.floor(position.y));
        this._triggered = false;

        this.cancel();
        this.timerId = window.setTimeout(() => {
            this.timerId = -1;

            const image = usePlaceStore.getState().image;
            if (!image) return;

            const point = this.point;
            if (isOutsideCanvas(point, image.size)) return;

            this._triggered = true;
            this.onTrigger(point);

            navigator.vibrate?.(15);
        }, settings.longPressPicker.durationMs);
    }

    private onMove(event: FederatedPointerEvent) {
        if (this.timerId === -1) return;
        if (event.pointerType !== "touch") return;

        const dx = event.global.x - this.origin.x;
        const dy = event.global.y - this.origin.y;

        if (
            Math.abs(dx) >= this.viewport.threshold ||
            Math.abs(dy) >= this.viewport.threshold
        ) {
            this.cancel();
        }
    }

    private onEnd() {
        this.cancel();
    }

    private cancel() {
        if (this.timerId !== -1) {
            window.clearTimeout(this.timerId);
            this.timerId = -1;
        }
    }

    /**
     * Detaches from the viewport by hand rather than relying on the viewport's
     * own teardown: a press still in flight would otherwise fire onTrigger()
     * against a destroyed pointer 300ms after the canvas went away.
     */
    public destroy() {
        this.cancel();

        this.viewport.off("pointerdown", this.onStart, this);
        this.viewport.off("pointermove", this.onMove, this);
        this.viewport.off("pointerup", this.onEnd, this);
        this.viewport.off("pointerupoutside", this.onEnd, this);
        this.viewport.off("pointercancel", this.onEnd, this);
    }
}
