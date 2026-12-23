import { requestPlaceFrame } from "@utils/placeFrame";
import { Assets, Sprite, Texture, type FederatedPointerEvent } from "pixi.js";

export class OverlayButton extends Sprite {
    constructor(src: string, xOffset: number, onClick: () => void) {
        super();

        this.eventMode = "static";
        this.setup(src);

        this.position.set(xOffset, -6);

        /* Both ends of the press are swallowed so the stencil underneath does
         * not also take it as a grab - it pauses the viewport's drag plugin on
         * the way down and writes a position on the way up, which is why the
         * button's own answer used to be deferred behind a 50ms timer to land
         * after all that. It can be immediate now. */
        this.on("pointerdown", (event: FederatedPointerEvent) =>
            event.stopPropagation(),
        );
        this.on("pointerup", (event: FederatedPointerEvent) => {
            event.stopPropagation();
            onClick();
        });

        this.alpha = 1;
    }

    async setup(src: string) {
        const texture = await Assets.load<Texture>({
            src,
            data: {
                width: 256,
                height: 256,
            },
            resolution: window.devicePixelRatio || 1,
        });

        // A stencil deleted while its icon was still loading would otherwise
        // have a texture assigned to a sprite that is already gone. Mirrors
        // OverlayDragArrows.load()'s own guard, for the same reason.
        if (this.destroyed) return;

        this.texture = texture;
        requestPlaceFrame();
        this.width = 5;
        this.height = 5;
    }
}
