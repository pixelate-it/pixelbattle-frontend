import { AppColor, type AppImage } from "@classes";
import { usePlaceStore } from "@stores";
import { bus } from "@utils/events";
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

    constructor() {
        super();

        this.setup();
    }

    private async setup() {
        this.eventMode = "static";

        this.bindImage(usePlaceStore.getState().image!);

        this.on("pointermove", this.onPointerMove.bind(this));
        this.on("pointerout", this.onPointerOut.bind(this));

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
        const position = event.getLocalPosition(this);
        const { x: width, y: height } = this.image.size;

        if (
            position.x < 0 ||
            position.x > width ||
            position.y < 0 ||
            position.y > height
        )
            return;

        const point = new Point(Math.floor(position.x), Math.floor(position.y));

        this.emit("hover", point);
    }

    private onPointerOut(_: FederatedPointerEvent) {
        this.emit("out");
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
