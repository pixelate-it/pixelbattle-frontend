import type { Layer, Point, Renderer } from "@pixelate-it/planar";

import { config } from "@config";
import { useLocaleStore, useNoticeStore } from "@stores";
import { requestPlaceFrame } from "@utils/placeFrame";

import { ALLOW_COLLAPSE, noticeLayout, paintNotice } from "../notice";

export function canvasSurface(renderer: Renderer, canvas: HTMLCanvasElement) {
    const { width, height } = canvas;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, width, height);

    return renderer.surface(width, height, pixels.data);
}

export class Notice {
    private card: Layer = { linear: true };
    private tab: Layer = { linear: true };
    private link?: ReturnType<typeof paintNotice>["linkRect"];

    private width = 0;
    private ratio = 0;
    private unsubscribe = useLocaleStore.subscribe(() => {
        this.ratio = 0;
        requestPlaceFrame();
    });

    constructor(private renderer: Renderer) {}

    private get opened() {
        return !ALLOW_COLLAPSE || useNoticeStore.getState().opened;
    }

    drawTab(width: number) {
        if (width !== this.width) {
            const layout = noticeLayout(width);

            Object.assign(this.card, layout.card);
            Object.assign(this.tab, layout.tab);
            this.width = width;
        }

        if (this.ratio !== devicePixelRatio) {
            const { canvas, tab, linkRect } = paintNotice();

            this.card.surface?.destroy();
            this.tab.surface?.destroy();

            this.card.surface = canvasSurface(this.renderer, canvas);
            this.tab.surface = canvasSurface(this.renderer, tab);
            this.link = linkRect;
            this.ratio = devicePixelRatio;
        }

        if (!this.opened) this.renderer.layers.push(this.tab);
    }

    drawCard() {
        if (this.opened) this.renderer.layers.push(this.card);
    }

    tap(p: Point) {
        if (p.x < this.width || !this.link) return;

        const layer = this.opened ? this.card : this.tab;
        const x = (p.x - layer.x!) / layer.width!;
        const y = p.y / layer.height!;

        if (x < 0 || y < 0 || x >= 1 || y >= 1) return;

        const dx = x * layer.surface!.width - this.link.x;
        const dy = y * layer.surface!.height - this.link.y;

        if (
            this.opened &&
            config.media.help[0] &&
            dx >= 0 &&
            dy >= 0 &&
            dx < this.link.w &&
            dy < this.link.h
        ) {
            window.open(config.media.help[0] + "/rules", "_blank", "noopener");
        } else if (ALLOW_COLLAPSE) {
            useNoticeStore.getState().setOpened(!this.opened);
        }
    }

    destroy() {
        this.unsubscribe();
    }
}
