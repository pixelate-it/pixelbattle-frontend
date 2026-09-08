import { useOverlayStore, type OverlayState } from "@stores";
import { Container, type DestroyOptions } from "pixi.js";
import { PlaceOverlay } from "./PlaceOverlay";
import type { Viewport } from "pixi-viewport";
import { bus } from "@utils/events";
import { KeyEventType, type PlaceKeyEvent } from "@utils";

export class PlaceOverlays extends Container {
    sprites: PlaceOverlay[] = [];
    private unsubscribe: (() => void) | null = null;

    constructor(viewport: Viewport) {
        super();
        this.interactiveChildren = true;

        // this.eventMode = "static";
        // this.hitArea = {
        //     contains: () => false,
        // };

        this.setup(viewport);
        bus.on("place:key_down", this.keyboardEvent);
    }

    keyboardEvent = ({ key }: PlaceKeyEvent) => {
        if (key === KeyEventType.TOGGLE_OVERLAYS) {
            useOverlayStore.getState().nextMode();
        }
    };

    destroy(options?: DestroyOptions): void {
        bus.off("place:key_down", this.keyboardEvent);

        this.unsubscribe?.();
        this.unsubscribe = null;

        // Without this the container was never actually torn down - and now
        // that the parent recurses, returning early here would stop the
        // recursion dead at this node and strand the sprites below it.
        super.destroy(options);
    }

    private setup(viewport: Viewport) {
        const check = (vi: OverlayState, vo?: OverlayState) => {
            const ai = vi.overlays.length;
            const bi = vo === undefined ? 0 : vo.overlays.length;

            if (ai > bi) {
                for (let i = bi; i < ai; i++) {
                    const v = new PlaceOverlay(i, viewport);
                    this.sprites.push(v);
                    this.addChild(v);
                }
            }
            if (ai < bi) {
                /* Everything past the new length goes, not just the last one:
                 * removeImage() drops exactly one today, but any shorter
                 * overlays array stranded the rest as live children.
                 * destroy() rather than removeChild() alone - the sprite keeps
                 * its own store subscription otherwise, and would go on
                 * rebuilding textures for an overlay that no longer exists. */
                for (const sprite of this.sprites.splice(ai)) {
                    this.removeChild(sprite);
                    // children: true - PlaceOverlay's own sprite, drag
                    // backdrop and accept/cancel buttons are all children of
                    // it, and none of them tear down on their own otherwise.
                    sprite.destroy({ children: true });
                }
            }
        };
        check(useOverlayStore.getState());
        this.unsubscribe = useOverlayStore.subscribe(check);
    }
}
