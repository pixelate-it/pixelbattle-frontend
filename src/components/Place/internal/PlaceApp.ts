import { Application } from "pixi.js";
import { Viewport } from "pixi-viewport";
import type { RefObject } from "preact";
import { usePickerStore, type PlaceState } from "@stores";
import { PlaceContainer } from "./PlaceContainer";
import { config } from "@config";

export class PlaceApp {
    public app: Application;
    public viewport: Viewport;
    public container: PlaceContainer | null = null;

    private constructor(
        public canvasRef: RefObject<HTMLCanvasElement>,
        app: Application,
        viewport: Viewport
    ) {
        this.app = app;
        this.viewport = viewport;

        usePickerStore.subscribe((event, prev) => {
            if (prev.isEnabled.lock !== event.isEnabled.lock) {
                if (event.isEnabled.lock) {
                    this.viewport.plugins.pause("drag");
                    this.viewport.plugins.pause("wheel");
                    this.viewport.plugins.pause("pinch");
                }
                if (!event.isEnabled.lock) {
                    this.viewport.plugins.resume("drag");
                    this.viewport.plugins.resume("wheel");
                    this.viewport.plugins.resume("pinch");
                }
            }
        });
        usePickerStore.getState().subOnKeyboard();
    }

    public static async create(
        canvasRef: RefObject<HTMLCanvasElement>
    ): Promise<PlaceApp> {
        const app = new Application();
        const rect = canvasRef.current!.getBoundingClientRect();
        const realWidth = rect.width * window.devicePixelRatio;
        const realHeight = rect.height * window.devicePixelRatio;

        await app.init({
            canvas: canvasRef.current!,
            width: realWidth,
            height: realHeight,
            backgroundColor: config.defaults.colors.background,
            preference: "webgl",
            autoDensity: false,
            antialias: true,
            roundPixels: true
        });

        const viewport = new Viewport({
            screenWidth: realWidth,
            screenHeight: realHeight,
            worldWidth: config.defaults.worldSize.x,
            worldHeight: config.defaults.worldSize.y,
            events: app.renderer.events,
            disableOnContextMenu: true
        });

        viewport
            .drag()
            .pinch()
            .wheel()
            .clampZoom({ minScale: 1, maxScale: 50 });

        app.stage.addChild(viewport);

        const instance = new PlaceApp(canvasRef, app, viewport);
        window.addEventListener("resize", instance.onResize);

        return instance;
    }

    public load(place: PlaceState) {
        const size = place.image!.size;

        const container = new PlaceContainer(this.viewport, this.canvasRef);
        this.container = container;
        this.viewport.worldWidth = size.x;
        this.viewport.worldHeight = size.y;
        this.viewport.addChild(container);

        const rect = this.canvasRef.current!.getBoundingClientRect();
        const realWidth = rect.width * window.devicePixelRatio;
        const realHeight = rect.height * window.devicePixelRatio;
        const initialZoom =
            Math.min(realWidth / size.x, realHeight / size.y) * 0.9;

        this.viewport
            .moveCenter(size.x / 2, size.y / 2)
            .setZoom(initialZoom, true)
            .on("clicked", container.onClick.bind(container));

        place.setContainer(container);
    }

    destroy() {
        window.removeEventListener("resize", this.onResize);

        this.viewport.destroy();
        this.app.destroy(true);
    }

    private onResize = () => {
        const rect = this.canvasRef.current!.getBoundingClientRect();

        const realWidth = rect.width * window.devicePixelRatio;
        const realHeight = rect.height * window.devicePixelRatio;

        this.app.renderer.resize(realWidth, realHeight);
        this.viewport.resize(realWidth, realHeight);
    };
}
