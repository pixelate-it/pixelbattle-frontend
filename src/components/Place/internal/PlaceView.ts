import { Point } from "@classes/Point";
import { requestPlaceFrame } from "@utils/placeFrame";
import { AppColor, type AppImage } from "@classes";
import type { DirtyTexels } from "@classes/DirtyTexels";
import { usePlaceStore } from "@stores";
import { bus } from "@utils/events";
import type { RefObject } from "preact";
import {
    Sprite,
    FederatedPointerEvent,
    Texture,
    BufferImageSource,
} from "pixi.js";
import { isOutsideCanvas } from "./canvasBounds";

export class PlaceView extends Sprite {
    get image() {
        if (usePlaceStore.getState().image === null) {
            throw new Error("Can't find image");
        }
        return usePlaceStore.getState().image!;
    }

    get size() {
        if (usePlaceStore.getState().image === null) {
            throw new Error("Can't find image");
        }
        return usePlaceStore.getState().image!.size;
    }

    public isZommed = false;
    public isDragged = false;

    // Bound once so the same reference can be detached from an image that is
    // being swapped out - .bind() at each call site would produce a new
    // function every time and strand a listener on every reload.
    private readonly boundPixelUpdate = this.onPixelUpdate.bind(this);
    // Same reasoning for the bus listener: an inline closure can never be
    // handed back to bus.off(), so a remounted view would leave the old one
    // alive, rebinding textures it has already destroyed.
    private readonly boundReload = (image: AppImage) => this.bindImage(image);
    private observed: AppImage | null = null;
    /** Whether the last move put the pointer on a real pixel of the canvas. */
    private inside = false;
    private readonly local = new Point();
    private lastX = -1;
    private lastY = -1;

    constructor(private canvasRef: RefObject<HTMLCanvasElement | null>) {
        super();

        this.setup();
    }

    private async setup() {
        this.eventMode = "static";

        this.bindImage(usePlaceStore.getState().image!);

        /* Global, not this sprite's own "pointermove"/"pointerout". Those are
         * delivered by hit-testing, so anything drawn over the canvas took the
         * hover with it: a stencil, the heatmap, the snapshot selection. What
         * the player saw was the coordinates going to "-1, -1", the cursor
         * disappearing at the edge of a stencil the way it does at the edge of
         * the world, and every keybind aiming at whatever pixel the pointer had
         * last been allowed to touch. None of those layers is a thing you point
         * *at* - they are things drawn on top of the pixel you are pointing at,
         * and the pixel is decided by where the pointer is, not by what happens
         * to be painted there. */
        this.on("globalpointermove", this.onPointerMove, this);

        // A reload can hand back a different AppImage entirely (the canvas
        // was expanded - see usePlaceStore's fetchImage), so rebind instead of
        // only refreshing the texture: otherwise incoming pixels would keep
        // firing "update" on the old, detached image and never repaint.
        bus.on("place:reload", this.boundReload);
    }

    public override destroy(options?: Parameters<Sprite["destroy"]>[0]) {
        bus.off("place:reload", this.boundReload);

        this.observed?.removeEventListener("update", this.boundPixelUpdate);
        this.observed = null;

        const texture = this.texture;
        super.destroy(options);
        texture.destroy(true);
    }

    private bindImage(image: AppImage) {
        // An in-place reload already announced a full update.
        if (this.observed === image) return;

        this.observed?.removeEventListener("update", this.boundPixelUpdate);

        const previous = this.texture;

        /* Uploaded straight from the image's own buffer - the array below is
         * the one AppImage writes pixels into, not a copy of it, so a placement
         * reaches the GPU without a canvas in between to copy it through and
         * have the browser snapshot on the way out. */
        this.texture = new Texture({
            source: new BufferImageSource({
                resource: image.bytes,
                width: image.size.x,
                height: image.size.y,
                /* Explicit, and not a formality: BufferImageSource infers the
                 * format from the array's type and has no branch for an 8-bit
                 * one, so both Uint8Array and Uint8ClampedArray fall through to
                 * its "bgra8unorm" default - which renders every pixel with red
                 * and blue swapped. */
                format: "rgba8unorm",
                /* The buffer holds plain ImageData bytes, so alpha is not
                 * premultiplied, and nothing would premultiply it here anyway:
                 * WebGL ignores UNPACK_PREMULTIPLY_ALPHA for an ArrayBufferView
                 * upload. Sound because the place canvas is opaque - a
                 * translucent image must not take this path. */
                alphaMode: "no-premultiply-alpha",
                scaleMode: "nearest",
            }),
        });

        // Replacing a Sprite's texture doesn't free the old GPU resource, and
        // after a resize the previous one is unreachable - drop it explicitly
        // rather than accumulating one per expansion.
        if (previous && previous !== Texture.EMPTY) {
            previous.destroy(true);
        }

        image.addEventListener("update", this.boundPixelUpdate);
        this.observed = image;
    }

    private onPointerMove(event: FederatedPointerEvent) {
        /* Pixi binds "pointermove" to the *document*, not to its canvas, so
         * "globalpointermove" fires for the whole page - including every move
         * across the side panels and the palette that sit over the canvas.
         *
         * Those count as leaving the canvas, exactly like moving off its edge
         * does. The hover is a promise about where the next action will land,
         * and it can only be kept while the pointer is on the thing the action
         * happens to: held through a move onto a panel it stopped following
         * the cursor, and a keybind pressed there - place, pick, profile -
         * went to whichever pixel the pointer had last been allowed to touch
         * rather than to the one under it, which is how it was reported.
         *
         * Note this is about the *page's* chrome, not about anything drawn on
         * the canvas. A stencil, the heatmap and the snapshot selection are
         * all painted over the pixel you are pointing at rather than being
         * things you point at, and they are why the hover comes from a global
         * move rather than from this sprite's own hit-tested one. */
        const onCanvas = event.nativeEvent.target === this.canvasRef.current;

        const image = usePlaceStore.getState().image;
        if (!image) return;

        if (!onCanvas && !this.inside) return;
        const position = event.getLocalPosition(this, this.local);

        const outside = !onCanvas || isOutsideCanvas(position, image.size);

        if (outside) {
            /* Only on the way out. This runs on every mouse move across the
             * background around the canvas and across every panel over it, and
             * "out" clears the coordinates readout and hides the cursor - both
             * of which are already true by the second move. */
            if (!this.inside) return;

            this.inside = false;
            this.emit("out");
            return;
        }

        const x = Math.floor(position.x),
            y = Math.floor(position.y);
        if (this.inside && x === this.lastX && y === this.lastY) return;
        this.inside = true;
        this.lastX = x;
        this.lastY = y;
        this.emit("hover", new Point(x, y));
    }

    private onPixelUpdate(event: Event) {
        const dirty = (event as CustomEvent<DirtyTexels>).detail;
        dirty.upload(this.texture.source as BufferImageSource);
        requestPlaceFrame();
    }

    public setSquare(pos: Point, color: AppColor) {
        this.image.setPixel(pos, color);

        this.emit("place", pos);
    }

    // Repaints a pixel without emitting "place" - used to undo an optimistic
    // paint after a failed placement. Emitting "place" here would make
    // PlaceContainer treat the revert as a brand new placement and restart
    // the cooldown timer for a pixel that was never actually placed.
    public revertSquare(pos: Point, color: AppColor) {
        this.image.setPixel(pos, color);
    }
}
