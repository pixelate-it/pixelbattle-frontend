import { useOverlayStore, type OverlayState } from "@stores";
import { Container, Sprite, Texture, type DestroyOptions } from "pixi.js";
import { PlaceOverlay } from "./PlaceOverlay";
import type { Viewport } from "pixi-viewport";
import { bus } from "@utils/events";
import { KeyEventType, type PlaceKeyEvent } from "@utils";

export class PlaceOverlays extends Container {
    sprites: Sprite[] = [];
    constructor(viewport: Viewport) {
        super();
        this.interactiveChildren = true;

        this.eventMode = "static";
        this.hitArea = {
            contains: () => false
        };

        this.setup(viewport);
        bus.on("place:key_down", this.keyboardEvent);
    }

    keyboardEvent = ({ key }: PlaceKeyEvent) => {
        if (key === KeyEventType.TOGGLE_OVERLAYS) {
            useOverlayStore.getState().nextMode();
        }
    };

    destroy(_?: DestroyOptions): void {
        bus.off("place:key_down", this.keyboardEvent);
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
                const v = this.sprites[bi - 1];
                this.removeChild(v);
                this.sprites = this.sprites.filter(
                    (vi, vo, _) => vo !== bi - 1
                );
            }
        };
        check(useOverlayStore.getState());
        useOverlayStore.subscribe(check);
    }
}

class Corner extends Container {
    border: Sprite;
    background: Sprite;

    constructor(size: number) {
        super();

        this.background = new Sprite(Texture.WHITE);
        this.background.width = size;
        this.background.height = size;
        this.background.tint = 0xb2d8d8;
        this.background.anchor.set(0.5);

        this.border = new Sprite(Texture.WHITE);
        this.border.width = size + 0.25;
        this.border.height = size + 0.25;
        this.border.tint = 0x000000;
        this.border.anchor.set(0.5);

        this.addChild(this.border);
        this.addChild(this.background);
        this.interactive = false;
        this.interactiveChildren = false;
    }
}
