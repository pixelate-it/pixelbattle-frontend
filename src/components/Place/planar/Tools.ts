import type { Input, Point as Position, Renderer } from "@pixelate-it/planar";

import { Point } from "@classes/Point";
import { config } from "@config";
import {
    useOverlayStore,
    usePickerStore,
    usePlaceStore,
    useSettingsStore,
    useSnapshotStore,
} from "@stores";

import { isOutsideCanvas } from "../internal/canvasBounds";
import { pickColorAt } from "../internal/pickColorAt";
import { applyColorPick } from "../internal/PlaceColorPicker";

import { Stencils } from "./Stencils";
import { Selection } from "./Selection";

export class Tools {
    readonly selection = new Selection();
    readonly stencils: Stencils;

    private contacts = new Set<number>();
    private owner?: number;
    private button?: "accept" | "cancel";

    private timer?: number;
    private origin = new Point();
    private slop = 0;

    constructor(
        private renderer: Renderer,
        private input: Input,
    ) {
        this.stencils = new Stencils(renderer);
    }

    private cancelHold() {
        clearTimeout(this.timer);
        this.timer = undefined;
    }

    down(event: PointerEvent, screen: Position) {
        this.cancelHold();
        this.contacts.add(event.pointerId);

        const bounds = usePlaceStore.getState().image?.size;
        if (this.contacts.size > 1 || event.button !== 0 || !bounds) return;

        const camera = this.renderer.camera;
        const p = camera.screenToWorld(screen.x, screen.y);
        const step = useSnapshotStore.getState().currentStep;

        if (step === "first_capture" || step === "capturing") {
            if (!this.selection.begin(p, camera.zoom, bounds)) return;

            this.owner = event.pointerId;
            return true;
        }

        this.button = this.stencils.button(p);
        if (this.button) {
            this.owner = event.pointerId;
            return true;
        }

        const index = this.stencils.hit(p);
        const overlays = useOverlayStore.getState();

        this.origin.copyFrom(screen);
        this.slop = this.input.options.threshold ?? 5;

        if (index >= 0) {
            if (overlays.draggingMode && index === overlays.current) {
                this.stencils.begin(p);
                this.owner = event.pointerId;
                return true;
            }

            this.slop = Math.min(this.slop, camera.zoom * 0.75);

            const target = overlays.overlays[index];

            this.timer = window.setTimeout(() => {
                this.timer = undefined;

                const state = useOverlayStore.getState();
                const start = camera.screenToWorld(
                    this.origin.x,
                    this.origin.y,
                );

                if (
                    state.overlays[index] !== target ||
                    this.stencils.hit(start) !== index
                )
                    return;

                state.pickUp(index);
                this.stencils.begin(start);
                this.owner = event.pointerId;
                this.input.capture(event.pointerId);
            }, config.time.overlayPress);
            return;
        }

        const picker = usePickerStore.getState().isEnabled;
        const settings = useSettingsStore.getState().longPressPicker;

        if (
            event.pointerType !== "touch" ||
            !settings.enabled ||
            picker.color ||
            picker.profile
        )
            return;

        this.timer = window.setTimeout(() => {
            this.timer = undefined;

            const size = usePlaceStore.getState().image?.size;
            const point = camera.screenToWorld(this.origin.x, this.origin.y);
            if (!size || isOutsideCanvas(point, size)) return;

            this.input.capture(event.pointerId);
            applyColorPick(
                pickColorAt(
                    new Point(Math.floor(point.x), Math.floor(point.y)),
                ),
            );
            navigator.vibrate?.(15);
        }, settings.durationMs);
    }

    move(id: number, screen: Position, p: Position) {
        if (
            this.timer !== undefined &&
            Math.max(
                Math.abs(this.origin.x - screen.x),
                Math.abs(this.origin.y - screen.y),
            ) >= this.slop
        ) {
            this.cancelHold();
        }

        if (this.owner !== id) return;

        const bounds = usePlaceStore.getState().image?.size;
        if (bounds) this.selection.move(p, bounds);

        this.stencils.move(p);
    }

    up = (event: PointerEvent, screen: Position, cancelled: boolean) => {
        this.contacts.delete(event.pointerId);
        this.cancelHold();

        if (this.owner !== event.pointerId) return;

        this.owner = undefined;
        const p = this.renderer.camera.screenToWorld(screen.x, screen.y);
        const bounds = usePlaceStore.getState().image?.size;

        if (!cancelled) {
            if (bounds) this.selection.move(p, bounds, true);

            this.stencils.move(p);

            if (this.button && this.button === this.stencils.button(p)) {
                const state = useOverlayStore.getState();
                if (this.button === "cancel") state.restoreOldPosition();

                state.toggleDraggingMode();
            }
        }

        this.button = undefined;
        this.stencils.end(cancelled);
        this.selection.end(cancelled);
    };

    destroy() {
        this.cancelHold();
        this.stencils.destroy();
        this.selection.end(true);
    }
}
