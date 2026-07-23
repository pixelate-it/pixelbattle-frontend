import { AppColor } from "@classes";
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

    constructor() {
        super();

        this.setup();
    }

    private async setup() {
        this.eventMode = "static";

        this.texture = Texture.from({
            resource: usePlaceStore.getState().image!.canvas,
            scaleMode: "nearest"
        });

        usePlaceStore
            .getState()
            .image!.canvas.addEventListener(
                "update",
                this.onPixelUpdate.bind(this)
            );
        this.on("pointermove", this.onPointerMove.bind(this));
        this.on("pointerout", this.onPointerOut.bind(this));
        bus.on("place:reload", (image) => {
            this.texture = Texture.from({
                resource: image.canvas,
                scaleMode: "nearest"
            });
        });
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
