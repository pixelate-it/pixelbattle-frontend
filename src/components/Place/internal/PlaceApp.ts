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

        // width/height here are logical (CSS) pixels, not device pixels -
        // resolution is what tells Pixi to render at a sharper internal
        // buffer size. Passing device-pixel-multiplied dimensions AS width/
        // height while leaving resolution at its default of 1 (as this used
        // to) still renders crisply, but silently breaks Pixi's own touch/
        // pointer coordinate mapping on any devicePixelRatio != 1 screen -
        // i.e. every phone - since EventSystem.mapPositionToPoint divides
        // by `resolution` to convert client coordinates back to world
        // space, and that division no longer cancels out the DPR scaling
        // baked into the canvas's buffer size.
        await app.init({
            canvas: canvasRef.current!,
            width: rect.width,
            height: rect.height,
            resolution: window.devicePixelRatio,
            backgroundColor: config.defaults.colors.background,
            preference: "webgl",
            autoDensity: false,
            antialias: true,
            roundPixels: true
        });

        const viewport = new Viewport({
            screenWidth: rect.width,
            screenHeight: rect.height,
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
        const widthRatio = rect.width / size.x;
        const heightRatio = rect.height / size.y;

        // Math.max is a "cover" fit: zoom enough that the *more*
        // constrained dimension is filled, cropping the other. That's
        // fine in portrait, but on a wide/short (landscape) viewport it
        // zooms in based on width alone, and the same zoom crops height
        // down to a sliver - verified this could leave less than a
        // quarter of the world visible vertically on a phone turned
        // sideways. Landscape uses Math.min instead (a "contain" fit -
        // never crops, letterboxes a bit top/bottom or left/right
        // instead) - portrait keeps the cover fit since it doesn't run
        // into this problem in practice and its zoom level is already
        // tuned around it.
        const isLandscape = rect.width > rect.height;
        const initialZoom =
            (isLandscape
                ? Math.min(widthRatio, heightRatio)
                : Math.max(widthRatio, heightRatio)) * 0.75;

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

        // resolution isn't passed here - resize() keeps whatever was set
        // at init when omitted.
        this.app.renderer.resize(rect.width, rect.height);
        this.viewport.resize(rect.width, rect.height);
    };
}
