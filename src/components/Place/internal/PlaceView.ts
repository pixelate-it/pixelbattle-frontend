import { AppColor, type AppImage } from "@classes";
import { usePlaceStore } from "@stores";
import { bus } from "@utils/events";
import type { RefObject } from "preact";
import { Point, Sprite, FederatedPointerEvent, Texture } from "pixi.js";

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

    // Bound once so the same reference can be detached from a canvas that is
    // being swapped out - .bind() at each call site would produce a new
    // function every time and strand a listener on every reload.
    private readonly boundPixelUpdate = this.onPixelUpdate.bind(this);
    // Same reasoning for the bus listener: an inline closure can never be
    // handed back to bus.off(), so a remounted view would leave the old one
    // alive, rebinding textures it has already destroyed.
    private readonly boundReload = (image: AppImage) => this.bindImage(image);
    private observedCanvas: HTMLCanvasElement | null = null;
    /** Whether the last move put the pointer on a real pixel of the canvas. */
    private inside = false;

    constructor(private canvasRef: RefObject<HTMLCanvasElement>) {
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
        // firing "update" on the old, detached canvas and never repaint.
        bus.on("place:reload", this.boundReload);
    }

    public override destroy(options?: Parameters<Sprite["destroy"]>[0]) {
        bus.off("place:reload", this.boundReload);

        this.observedCanvas?.removeEventListener(
            "update",
            this.boundPixelUpdate,
        );
        this.observedCanvas = null;

        super.destroy(options);
    }

    private bindImage(image: AppImage) {
        if (this.observedCanvas === image.canvas) {
            this.texture.source.update();
            return;
        }

        this.observedCanvas?.removeEventListener(
            "update",
            this.boundPixelUpdate,
        );

        const previous = this.texture;

        this.texture = Texture.from({
            resource: image.canvas,
            scaleMode: "nearest",
        });

        // Replacing a Sprite's texture doesn't free the old GPU resource, and
        // after a resize the previous one is unreachable - drop it explicitly
        // rather than accumulating one per expansion.
        if (previous && previous !== Texture.EMPTY) {
            previous.destroy(true);
        }

        image.canvas.addEventListener("update", this.boundPixelUpdate);
        this.observedCanvas = image.canvas;
    }

    private onPointerMove(event: FederatedPointerEvent) {
        /* Pixi binds "pointermove" to the *document*, not to its canvas, so
         * "globalpointermove" fires for the whole page - including every move
         * across the side panels and the palette that sit over the canvas.
         *
         * Those are deliberately not answered. The pointer is not on the canvas
         * then, and the last pixel it was on is the honest reading: it is what
         * the cursor is still drawn on, and a keybind pressed while reaching
         * for the palette has to act on something. Only a move actually
         * delivered to the canvas element updates - or clears - the hover. */
        if (event.nativeEvent.target !== this.canvasRef.current) return;

        const image = usePlaceStore.getState().image;
        if (!image) return;

        const position = event.getLocalPosition(this);
        const { x: width, y: height } = image.size;

        /* `>=`, not `>`. A pointer exactly on the far edge floors to `width`,
         * which is one past the last column: out of bounds for the id the
         * server is sent, and refused there - after the cooldown had already
         * been started for it. */
        const outside =
            position.x < 0 ||
            position.x >= width ||
            position.y < 0 ||
            position.y >= height;

        if (outside) {
            /* Only on the way out. This runs on every mouse move across the
             * background around the canvas, and "out" clears the coordinates
             * readout and hides the cursor - both of which are already true by
             * the second move. */
            if (!this.inside) return;

            this.inside = false;
            this.emit("out");
            return;
        }

        this.inside = true;

        const point = new Point(Math.floor(position.x), Math.floor(position.y));

        this.emit("hover", point);
    }

    private onPixelUpdate() {
        this.texture.source.update();
    }

    public setSquare(pos: Point, color: AppColor) {
        this.image.setPixel(pos, color);

        this.emit("place", { point: pos, color });
    }

    // Repaints a pixel without emitting "place" - used to undo an optimistic
    // paint after a failed placement. Emitting "place" here would make
    // PlaceContainer treat the revert as a brand new placement and restart
    // the cooldown timer for a pixel that was never actually placed.
    public revertSquare(pos: Point, color: AppColor) {
        this.image.setPixel(pos, color);
    }
}
