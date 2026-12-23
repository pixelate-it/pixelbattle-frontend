import type { Layer, Renderer } from "@pixelate-it/planar";

import { AppFetch, AppImage } from "@classes";
import { config } from "@config";
import { useGridStore, useHeatmapStore } from "@stores";
import { bus } from "@utils/events";

export class Board {
    private detach?: () => void;
    private current?: AppImage;
    private readonly base: Layer = {};
    private readonly grid: Layer = { grid: 1, color: 0x888888, opacity: 0.35 };

    private readonly heat: Layer = {};
    private timer?: ReturnType<typeof setInterval>;
    private generation = 0;
    private etag: string | null = null;
    private unwatch: () => void;

    constructor(
        private renderer: Renderer,
        image: AppImage,
    ) {
        this.bind(image);
        bus.on("place:reload", this.bind);

        this.unwatch = useHeatmapStore.subscribe(this.toggleHeat);
        this.toggleHeat();
    }

    private bind = (image: AppImage) => {
        if (this.current === image) return;

        this.detach?.();
        this.base.surface?.destroy();

        const { x, y } = image.size;
        const surface = this.renderer.surface(x, y, image.bytes);

        this.base.surface = surface;
        this.current = image;

        this.grid.width = x;
        this.grid.height = y;

        this.detach = image.trackRegions((left, top, width, height) => {
            surface.update(left, top, width, height);
        });

        this.renderer.invalidate();
    };

    private stopHeat() {
        this.generation++;
        clearInterval(this.timer);
        this.timer = undefined;

        this.heat.surface?.destroy();
        this.heat.surface = undefined;
        this.etag = null;
    }

    private toggleHeat = () => {
        if (!useHeatmapStore.getState().visible) {
            this.stopHeat();
            return;
        }

        if (this.timer !== undefined) return;

        void this.refresh();
        this.timer = setInterval(this.refresh, config.time.update.heatmap);
    };

    private refresh = async () => {
        const ticket = ++this.generation;

        try {
            const next = await AppFetch.heatmap(this.etag);

            if (!next || ticket !== this.generation) return;

            const { bytes, size } = AppImage.fromImage(next.image, false);
            const previous = this.heat.surface;

            if (
                previous &&
                previous.width === size.x &&
                previous.height === size.y
            ) {
                previous.data.set(bytes);
                previous.update();
            } else {
                previous?.destroy();
                this.heat.surface = this.renderer.surface(
                    size.x,
                    size.y,
                    bytes,
                );
                this.renderer.invalidate();
            }

            this.etag = next.etag;
        } catch {
            // Keep the last complete map while the service is unavailable.
        }
    };

    draw() {
        const map = this.heat.surface;
        const base = this.base.surface!;

        if (!map || map.width !== base.width || map.height !== base.height) {
            this.renderer.layers.push(this.base);
        }

        if (map) this.renderer.layers.push(this.heat);
    }

    drawGrid() {
        if (useGridStore.getState().visible && this.renderer.camera.zoom >= 4) {
            this.renderer.layers.push(this.grid);
        }
    }

    destroy() {
        bus.off("place:reload", this.bind);
        this.detach?.();
        this.unwatch();
        this.stopHeat();
    }
}
