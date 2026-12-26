import type { Layer, Point, Renderer } from "@pixelate-it/planar";

import { AppColor } from "@classes";
import {
    displayedCorner,
    territoriesShown,
    useInfoStore,
    useModesStore,
    useTerritoriesStore,
    useTimeTravelStore,
} from "@stores";
import { sectorOrigin, toRender } from "@utils";
import { requestPlaceFrame } from "@utils/placeFrame";

import { FILL_ALPHA, BORDER_ALPHA, territoryColor } from "../territoryStyle";

export class Guides {
    private sectors: Layer[] = [];
    private release?: () => void;

    private width = 0;
    private height = 0;
    private side = 0;
    private frame: Layer[] = [];
    private dirty = true;

    private refresh = () => {
        this.dirty = true;
        requestPlaceFrame();
    };

    private subscriptions = [
        useTerritoriesStore.subscribe((next, prev) => {
            if (next.map !== prev.map || next.visible !== prev.visible)
                this.refresh();
        }),
        useTimeTravelStore.subscribe((next, prev) => {
            if (next.active !== prev.active || next.corner !== prev.corner)
                this.refresh();
        }),
        useInfoStore.subscribe(({ info }, previous) => {
            const before = previous.info;

            if (
                info?.tagsEnabled !== before?.tagsEnabled ||
                info?.canvas?.minX !== before?.canvas?.minX ||
                info?.canvas?.minY !== before?.canvas?.minY
            )
                this.refresh();
        }),
    ];

    constructor(private renderer: Renderer) {}

    private rebuild(size: Point) {
        this.sectors.length = 0;
        this.dirty = false;

        if (!territoriesShown()) {
            this.release?.();
            this.release = undefined;
            return;
        }

        this.release ??= useTerritoriesStore.getState().watch({ poll: false });

        const { map, index } = useTerritoriesStore.getState();
        if (!map || !index) return;

        const corner = displayedCorner();

        for (const sector of map.sectors) {
            if (sector.holder === null) continue;

            const origin = toRender(
                sectorOrigin(sector, map.sectorSize),
                corner,
            );
            const x = Math.max(origin.x, 0);
            const y = Math.max(origin.y, 0);
            const width = Math.min(origin.x + map.sectorSize, size.x) - x;
            const height = Math.min(origin.y + map.sectorSize, size.y) - y;

            if (width <= 0 || height <= 0) continue;

            const color = new AppColor(
                territoryColor(index.tag(sector.holder)),
            ).toNumber();
            const rect = { x, y, width, height, color };

            this.sectors.push(
                { ...rect, opacity: FILL_ALPHA },
                { ...rect, opacity: BORDER_ALPHA, outline: 1 },
            );
        }
    }

    private border(size: Point, side: number) {
        for (const layer of this.frame) layer.surface?.destroy();

        this.frame.length = 0;
        this.side = side;

        if (side <= 1) return;

        // Two shared texture strips keep the draw count independent of the dash count.
        const pixels = new Uint8Array(side * 4);

        for (let i = 0; i < side; i++) {
            pixels.fill(0x88, i * 4, i * 4 + 3);
            pixels[i * 4 + 3] = i % 5 < 3 ? 255 : 0;
        }

        const x = (size.x - side) / 2;
        const y = (size.y - side) / 2;
        const horizontal = this.renderer.surface(side, 1, pixels);
        const vertical = this.renderer.surface(1, side, pixels);

        this.frame.push(
            { x, y, surface: horizontal, opacity: 0.9 },
            { x, y: y + side - 1, surface: horizontal, opacity: 0.9 },
            { x, y, surface: vertical, opacity: 0.9 },
            { x: x + side - 1, y, surface: vertical, opacity: 0.9 },
        );
    }

    drawSectors(size: Point) {
        const resized = size.x !== this.width || size.y !== this.height;
        const max =
            useModesStore.getState().find("inflation")?.inflation?.maxSide ?? 0;

        if (resized || max !== this.side) this.border(size, max);
        if (resized || this.dirty) this.rebuild(size);

        this.width = size.x;
        this.height = size.y;

        if (!this.sectors.length) return;

        const { camera, layers } = this.renderer;
        const dx = camera.width / (2 * camera.zoom);
        const dy = camera.height / (2 * camera.zoom);

        for (let i = 0; i < this.sectors.length; i += 2) {
            const box = this.sectors[i];

            if (
                box.x! >= camera.x + dx ||
                box.y! >= camera.y + dy ||
                box.x! + box.width! <= camera.x - dx ||
                box.y! + box.height! <= camera.y - dy
            )
                continue;

            layers.push(box, this.sectors[i + 1]);
        }
    }

    drawFrame() {
        for (const edge of this.frame) this.renderer.layers.push(edge);
    }

    destroy() {
        for (const unsubscribe of this.subscriptions) unsubscribe();

        this.release?.();
    }
}
