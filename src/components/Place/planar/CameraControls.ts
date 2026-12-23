import type { Camera } from "@pixelate-it/planar";
import { clamp, debounce } from "es-toolkit";

import { config } from "@config";
import {
    displayedCorner,
    usePickerStore,
    usePlaceStore,
    useSettingsStore,
} from "@stores";
import {
    fromRender,
    KeyEventType,
    readViewParams,
    toRender,
    writeViewParams,
    type PlaceKeyEvent,
} from "@utils";
import { bus } from "@utils/events";
import { requestPlaceFrame } from "@utils/placeFrame";

export class CameraControls {
    private zoomIn = false;
    private zoomOut = false;

    private frames = 0;
    private step = 0;
    private anchor = { x: 0, y: 0 };

    private lastX = NaN;
    private lastY = NaN;
    private lastZoom = NaN;

    constructor(private camera: Camera) {
        bus.on("place:key_down", this.press);
        bus.on("place:key_up", this.release);
        bus.on("place:sync_url", this.sync);
    }

    restore(width: number, height: number) {
        const { camera } = this;
        const horizontal = camera.width / width;
        const vertical = camera.height / height;

        const fit =
            camera.width > camera.height
                ? Math.min(horizontal, vertical)
                : Math.max(horizontal, vertical);

        const link = readViewParams(location.search);
        const point = link && toRender(link, displayedCorner());

        camera.set(
            point ? clamp(point.x, 0, width - 1) + 0.5 : width / 2,
            point ? clamp(point.y, 0, height - 1) + 0.5 : height / 2,
            link?.zoom ?? fit * 0.75,
        );

        this.remember();
    }

    private remember() {
        this.lastX = this.camera.x;
        this.lastY = this.camera.y;
        this.lastZoom = this.camera.zoom;
    }

    get view() {
        const size = usePlaceStore.getState().image?.size;
        const x = Math.floor(this.camera.x);
        const y = Math.floor(this.camera.y);

        const center = fromRender(
            size
                ? { x: clamp(x, 0, size.x - 1), y: clamp(y, 0, size.y - 1) }
                : { x, y },
            displayedCorner(),
        );

        return { ...center, zoom: this.camera.zoom };
    }

    private sync = () => {
        if (!usePlaceStore.getState().image) return;

        const url = writeViewParams(this.view, location.search);

        if (url !== location.search)
            history.replaceState(history.state, "", url);
    };

    private schedule = debounce(this.sync, 300);

    private key =
        (down: boolean) =>
        ({ key }: PlaceKeyEvent) => {
            if (key === KeyEventType.ZOOM_IN) this.zoomIn = down;
            else if (key === KeyEventType.ZOOM_OUT) this.zoomOut = down;
            else return;

            requestPlaceFrame();
        };

    private press = this.key(true);
    private release = this.key(false);

    interrupt() {
        this.frames = 0;
    }

    wheel = (x: number, y: number, factor: number) => {
        const current = this.camera.zoom;
        const { minScale, maxScale } = config.zoom.clamp;
        // Never carry zoom beyond a limit into the next wheel event.
        const target = clamp(
            (current + this.step * this.frames) * factor,
            minScale,
            maxScale,
        );
        if (target === current) return this.interrupt();

        this.frames = config.camera.wheelSmoothFrames;
        this.step = (target - current) / this.frames;
        this.anchor.x = x;
        this.anchor.y = y;

        requestPlaceFrame();
    };

    advance(ms: number) {
        const { camera } = this;
        const locked = usePickerStore.getState().isEnabled.lock;

        if (locked) this.interrupt();

        if (this.frames > 0) {
            camera.zoomAt(
                this.anchor.x,
                this.anchor.y,
                camera.zoom + this.step,
            );
            this.frames--;
        }

        const direction = Number(this.zoomIn) - Number(this.zoomOut);
        const zoom = camera.zoom;

        if (!locked && direction) {
            const speed = useSettingsStore.getState().zoomSpeed;
            const factor = speed ** ((direction * Math.min(ms, 100)) / 1000);

            camera.set(camera.x, camera.y, zoom * factor);
        }

        if (
            camera.x !== this.lastX ||
            camera.y !== this.lastY ||
            camera.zoom !== this.lastZoom
        ) {
            this.remember();
            this.schedule();
        }

        return this.frames > 0 || zoom !== camera.zoom;
    }

    destroy() {
        bus.off("place:key_down", this.press);
        bus.off("place:key_up", this.release);
        bus.off("place:sync_url", this.sync);

        this.schedule.cancel();
    }
}
