import type { Layer, Renderer, Point as Position } from "@pixelate-it/planar";

import type { AppImage } from "@classes";
import type { AppOverlay } from "@classes/AppOverlay";
import { Point } from "@classes/Point";
import { displayedCorner, OverlayViewMode, useOverlayStore } from "@stores";
import { fromRender, toRender } from "@utils";
import { requestPlaceFrame } from "@utils/placeFrame";

import { canvasSurface } from "./Notice";

interface Drag {
    overlay: AppOverlay;
    offset: Point;
    position: Point;
}

function visible(index: number) {
    const { current, viewMode } = useOverlayStore.getState();

    return (
        viewMode === OverlayViewMode.All ||
        (viewMode === OverlayViewMode.Single && index === current)
    );
}

export class Stencils {
    private layers = new Map<AppImage, Layer>();
    private drag?: Drag;

    private backdrop: Layer = { color: 0 };
    private arrows: Layer = { linear: true };
    private accept: Layer = { linear: true };
    private cancel: Layer = { linear: true };

    private loading = false;
    private disposed = false;

    private unsubscribe = useOverlayStore.subscribe((state) => {
        if (
            !state.draggingMode ||
            !visible(state.current) ||
            state.overlays[state.current] !== this.drag?.overlay
        ) {
            this.drag = undefined;
        }

        for (const [image, layer] of this.layers) {
            if (state.overlays.some((overlay) => overlay.image === image))
                continue;

            layer.surface?.destroy();
            this.layers.delete(image);
        }

        requestPlaceFrame();
    });

    constructor(private renderer: Renderer) {}

    hit(p: Position) {
        const { overlays } = useOverlayStore.getState();
        const point = fromRender(p, displayedCorner());

        for (let i = overlays.length - 1; i >= 0; i--) {
            if (!visible(i)) continue;

            const { position, image } = overlays[i];
            const x = point.x - position.x;
            const y = point.y - position.y;

            if (x >= 0 && y >= 0 && x < image.size.x && y < image.size.y)
                return i;
        }

        return -1;
    }

    button(p: Position) {
        const { overlays, current, draggingMode } = useOverlayStore.getState();

        if (!draggingMode || !visible(current) || !overlays[current]) return;

        const origin = toRender(overlays[current].position, displayedCorner());
        const x = p.x - origin.x;
        const y = p.y - origin.y;

        if (y < -6 || y >= -1) return;

        if (x >= 0 && x < 5) return "accept";
        if (x >= 6 && x < 11) return "cancel";
    }

    begin(p: Position) {
        const { overlays, current } = useOverlayStore.getState();
        const overlay = overlays[current];
        const point = fromRender(p, displayedCorner());

        this.drag = {
            overlay,
            offset: new Point(
                point.x - overlay.position.x,
                point.y - overlay.position.y,
            ),
            position: overlay.position.clone(),
        };

        requestPlaceFrame();
    }

    move(p: Position) {
        if (!this.drag) return;

        const point = fromRender(p, displayedCorner());
        const { position, offset } = this.drag;

        position.set(
            Math.round(point.x - offset.x),
            Math.round(point.y - offset.y),
        );
        requestPlaceFrame();
    }

    end(cancelled: boolean) {
        const drag = this.drag;
        this.drag = undefined;

        if (!drag) return;

        if (!cancelled) useOverlayStore.getState().setPosition(drag.position);

        requestPlaceFrame();
    }

    draw() {
        const { overlays, current, draggingMode } = useOverlayStore.getState();
        if (!overlays.length) return;

        const corner = displayedCorner();

        for (let i = 0; i < overlays.length; i++) {
            if (!visible(i)) continue;

            const overlay = overlays[i];
            const { image } = overlay;
            let layer = this.layers.get(image);

            if (!layer) {
                layer = {
                    surface: this.renderer.surface(
                        image.size.x,
                        image.size.y,
                        image.bytes,
                    ),
                };
                this.layers.set(image, layer);
            }

            const moving = this.drag?.overlay === overlay;
            const position = moving ? this.drag!.position : overlay.position;
            const alpha = moving ? 0.7 : 1;

            layer.x = position.x - corner.x;
            layer.y = position.y - corner.y;
            layer.opacity = (alpha * overlay.opacity) / 100;

            this.renderer.layers.push(layer);

            if (draggingMode && i === current) {
                this.drawTools(layer.x, layer.y, image.size, alpha);
            }
        }
    }

    private async icon(layer: Layer, name: string) {
        const image = new Image();
        image.src = "/images/icons/" + name + ".min.svg";

        try {
            await image.decode();
        } catch {
            return;
        }

        if (this.disposed) return;

        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 256;
        canvas.getContext("2d")!.drawImage(image, 0, 0, 256, 256);

        layer.surface = canvasSurface(this.renderer, canvas);
        requestPlaceFrame();
    }

    private drawTools(x: number, y: number, size: Position, opacity: number) {
        if (!this.loading) {
            this.loading = true;

            void this.icon(this.accept, "agree-button");
            void this.icon(this.cancel, "cancel-button");
            void this.icon(this.arrows, "arrows-move");
        }

        const side = Math.min(size.x, size.y);

        this.place(this.backdrop, x, y, size.x, size.y, 0.75 * opacity);
        this.place(
            this.arrows,
            x + (size.x - side) / 2,
            y + (size.y - side) / 2,
            side,
            side,
            opacity,
        );
        this.place(this.accept, x, y - 6, 5, 5, opacity);
        this.place(this.cancel, x + 6, y - 6, 5, 5, opacity);
    }

    private place(
        layer: Layer,
        x: number,
        y: number,
        width: number,
        height: number,
        opacity: number,
    ) {
        if (layer.linear && !layer.surface) return;

        layer.x = x;
        layer.y = y;
        layer.width = width;
        layer.height = height;
        layer.opacity = opacity;

        this.renderer.layers.push(layer);
    }

    destroy() {
        this.disposed = true;
        this.unsubscribe();
    }
}
