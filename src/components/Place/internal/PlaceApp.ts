import { Application } from "pixi.js";
import { Viewport } from "pixi-viewport";
import type { RefObject } from "preact";
import { clamp, debounce, type DebouncedFunction } from "es-toolkit";
import {
    useInfoStore,
    usePickerStore,
    usePlaceStore,
    useSettingsStore,
    type PlaceState,
} from "@stores";
import type { AppImage } from "@classes";
import {
    canvasCorner,
    readViewParams,
    fromRender,
    toRender,
    writeViewParams,
    KeyEventType,
    isTouchDevice,
    type PlaceKeyEvent,
} from "@utils";
import { bus } from "@utils/events";
import { PlaceContainer } from "./PlaceContainer";
import { applyViewportLock } from "./viewportLock";
import { config } from "@config";

/* Long enough that a drag or a decelerate settles into a single URL write,
 * short enough that the address bar is shareable as soon as you stop moving. */
const CAMERA_URL_DEBOUNCE_MS = 300;

export class PlaceApp {
    public app: Application;
    public viewport: Viewport;
    public container: PlaceContainer | null = null;

    private cameraSync?: DebouncedFunction<() => void>;
    private urlSync?: () => void;
    private unlisten: (() => void) | null = null;

    /**
     * Follows the artwork when a resize moves it under the camera.
     *
     * A resize does not move the art - it moves the coordinate system around
     * it, by exactly the change in the canvas origin. The camera is addressed
     * in those coordinates, so leaving it where it was means it is now looking
     * at whatever slid into that spot. On a season that resizes every couple
     * of minutes that reads as the canvas running away mid-stroke.
     */
    private readonly onShift = ({ x, y }: { x: number; y: number }) => {
        const center = this.viewport.center;

        this.viewport.moveCenter(center.x + x, center.y + y);

        /* pixi-viewport raises "moved" from its input plugins only, so a
         * camera moved by code leaves the address bar - and the next link
         * shared from it - naming where the player used to be. */
        this.viewport.emit("moved", {
            viewport: this.viewport,
            type: "animate",
        });
    };

    /**
     * Which zoom keys are down, as -1 / 0 / +1.
     *
     * Both at once cancel out rather than one winning: the keys are held, and
     * whichever the player lets go of first should be the one that stops.
     */
    private zoomHeld = { in: false, out: false };

    private readonly onZoomKey =
        (down: boolean) =>
        ({ key }: PlaceKeyEvent) => {
            if (key === KeyEventType.ZOOM_IN) this.zoomHeld.in = down;
            if (key === KeyEventType.ZOOM_OUT) this.zoomHeld.out = down;
        };

    private readonly onZoomDown = this.onZoomKey(true);
    private readonly onZoomUp = this.onZoomKey(false);

    /**
     * Advances a held zoom, once per rendered frame.
     *
     * On the ticker rather than a `setInterval`, so the zoom is applied on the
     * same schedule it is drawn on and a backgrounded tab stops rather than
     * accumulating.
     *
     * The speed is a factor per second and is applied as `speed ** seconds`,
     * not `speed * seconds`: zoom is multiplicative, so anything additive
     * crawls at 50x and jumps at 1x. Raising it to the frame's own elapsed time
     * also makes the result independent of the frame rate - a 30fps machine
     * covers the same distance per second held as a 144fps one.
     */
    private readonly onZoomTick = () => {
        const direction =
            (this.zoomHeld.in ? 1 : 0) - (this.zoomHeld.out ? 1 : 0);
        if (!direction) return;

        /* The lock holds the camera still, and it is one button covering the
         * whole camera - pausing the viewport's own drag/wheel/pinch plugins
         * says nothing about a path that does not go through them. */
        if (usePickerStore.getState().isEnabled.lock) return;

        const { minScale, maxScale } = config.zoom.clamp;
        const seconds = this.app.ticker.deltaMS / 1000;
        const speed = useSettingsStore.getState().zoomSpeed;

        const next = clamp(
            this.viewport.scale.x * speed ** (direction * seconds),
            minScale,
            maxScale,
        );
        if (next === this.viewport.scale.x) return;

        this.viewport.setZoom(next, true);

        /* pixi-viewport raises its events from the input plugins only, so a
         * camera moved by code has to say so itself or the address bar keeps
         * naming the zoom the player has just left. Debounced downstream (see
         * watchCamera), so a whole held press still costs one URL write. */
        this.viewport.emit("moved", {
            viewport: this.viewport,
            type: "animate",
        });
    };

    private readonly onReload = (image: AppImage) => {
        // The world *is* the canvas, so an expansion has to widen the
        // viewport's bounds too - otherwise drag/clamp keep confining the user
        // to the old dimensions even though the larger image already renders.
        this.viewport.worldWidth = image.size.x;
        this.viewport.worldHeight = image.size.y;
    };

    private constructor(
        public canvasRef: RefObject<HTMLCanvasElement>,
        app: Application,
        viewport: Viewport,
    ) {
        this.app = app;
        this.viewport = viewport;

        /* Applied here and not only on change: the store outlives the canvas,
         * so a viewport built after the lock was switched on - a remount, a
         * reload - would otherwise come up moving under a lit button. */
        applyViewportLock(this.viewport);

        this.unlisten = usePickerStore.subscribe((event, prev) => {
            if (prev.isEnabled.lock !== event.isEnabled.lock)
                applyViewportLock(this.viewport);
        });
        usePickerStore.getState().subOnKeyboard();
        bus.on("place:reload", this.onReload);
        bus.on("place:shift", this.onShift);
        bus.on("place:key_down", this.onZoomDown);
        bus.on("place:key_up", this.onZoomUp);
        this.app.ticker.add(this.onZoomTick);
    }

    public static async create(
        canvasRef: RefObject<HTMLCanvasElement>,
    ): Promise<PlaceApp | null> {
        /* Before anything reads the canvas' corner. `<Place>` mounts from its
         * own effect and races `bootstrap()`'s fetches, so without this the
         * camera aimed a shared `?x=&y=` link against a corner of (0, 0) -
         * right for a season that never moved, wrong by the whole expansion
         * for one that did - and every stencil drew in the wrong place and
         * then jumped once the real corner arrived. */
        await useInfoStore.getState().whenSettled();

        /* The effect that started this can unmount while the wait above is
         * in flight (a fast navigation away) - Preact has already detached
         * the canvas by then, and every dereference below assumed it was
         * still there. `canvasRef.current!` threw a TypeError instead, and
         * with no try/catch around the caller's un-awaited async IIFE that
         * became an unhandled rejection. */
        const canvas = canvasRef.current;
        if (!canvas) return null;

        const app = new Application();
        const rect = canvas.getBoundingClientRect();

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
            canvas,
            width: rect.width,
            height: rect.height,
            resolution: window.devicePixelRatio,
            backgroundColor: config.defaults.colors.background,
            // Pixi's own order is webgl, webgpu, canvas, so this asks for
            // nothing it would not already pick. Spelled out because it is a
            // decision rather than an accident: nothing here is draw-call
            // bound - the scene is a handful of sprites - and what it does
            // cost is the canvas the pixels live on being re-uploaded whole,
            // which is the same work under either backend.
            preference: "webgl",
            autoDensity: false,
            // Deliberately off. Pixi draws a sprite as two triangles, and on
            // some GPUs the MSAA resolve along the diagonal they share leaves
            // that row of pixels only partially covered - whatever is beneath
            // bleeds through at roughly a quarter, as a hairline one screen
            // pixel wide at any zoom, running corner to corner. It goes
            // unnoticed on the canvas sprite (its backdrop is the
            // near-identical page background) and is glaring on the heatmap,
            // which is an opaque sheet laid directly over the artwork.
            //
            // Nothing here wants smoothing anyway: every texture is
            // nearest-filtered pixel art, roundPixels already snaps geometry
            // to the pixel grid, and the note's text is baked into a
            // supersampled texture rather than drawn as geometry.
            antialias: false,
            /* Deliberately off, and it is what keeps the stencils lined up with
             * the artwork. `roundPixels` snaps each sprite's geometry to whole
             * *screen* pixels independently, so at a zoom that is not a whole
             * number two sprites whose world origins differ by a fraction round
             * in different directions - and the stencil's grid ends up a screen
             * pixel off the canvas' underneath it, at some zoom levels and not
             * others, which is exactly what it was reported as.
             *
             * Nothing is lost by leaving it off: every texture here is
             * nearest-filtered pixel art drawn through one shared viewport
             * transform, so without the per-sprite rounding they all land on
             * the same grid by construction. */
            roundPixels: false,
        });

        const viewport = new Viewport({
            screenWidth: rect.width,
            screenHeight: rect.height,
            worldWidth: config.defaults.worldSize.x,
            worldHeight: config.defaults.worldSize.y,
            events: app.renderer.events,
            disableOnContextMenu: true,
            /* How far the pointer may drift between down and up and still
             * count as a tap rather than a drag/pan - governs both pixel
             * placement (the "clicked" event below) and PlaceNotice's own
             * tap handling. Loosened on touch, where a tap always drifts a
             * few px against a finger's own contact size. */
            threshold: isTouchDevice()
                ? config.camera.tapThreshold.touch
                : config.camera.tapThreshold.mouse,
        });

        viewport
            .drag()
            .pinch()
            .wheel({ smooth: config.camera.wheelSmoothFrames })
            .clampZoom(config.zoom.clamp);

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

        /* A shared link (?x=&y=&zoom=) wins over the default framing. Clamped
         * to the canvas so a stale link from a smaller season - or a hand-typed
         * one - still lands somewhere real instead of off in empty space. */
        const shared = readViewParams(window.location.search);

        /* The link carries a pixel coordinate, so it keeps pointing at the
         * same artwork after an expansion moves the canvas around it.
         * Converted first and clamped second: a coordinate is legitimately
         * negative for anything in space an expansion added on the left or
         * top, and clamping before the conversion would fold that onto zero
         * and drop the camera in the corner. */
        const render = shared
            ? toRender(
                  shared,
                  canvasCorner(useInfoStore.getState().info?.canvas),
              )
            : null;

        const center = render
            ? {
                  // +0.5 centres the camera on the tile itself rather than on
                  // its top-left corner.
                  x: clamp(render.x, 0, size.x - 1) + 0.5,
                  y: clamp(render.y, 0, size.y - 1) + 0.5,
              }
            : { x: size.x / 2, y: size.y / 2 };

        this.viewport
            .moveCenter(center.x, center.y)
            .setZoom(shared?.zoom ?? initialZoom, true)
            .on("clicked", container.onClick.bind(container));

        this.watchCamera();

        place.setContainer(container);
    }

    /**
     * Mirrors the camera into the address bar so the URL is always a shareable
     * link to what the user is looking at.
     *
     * Writes with replaceState (never pushState) - panning must not fill up the
     * back button. preact-iso's router only listens for click/popstate and does
     * not patch history, so this cannot trigger a route re-render.
     */
    private watchCamera() {
        const sync = () => {
            const center = this.viewport.center;
            const size = usePlaceStore.getState().image?.size;
            if (!size) return;

            /* Clamped in render coordinates - the camera is always somewhere
             * on the canvas that exists - and converted only on the way into
             * the URL, which is where the value has to outlive the canvas it
             * was read off. */
            const render = {
                x: clamp(Math.floor(center.x), 0, size.x - 1),
                y: clamp(Math.floor(center.y), 0, size.y - 1),
            };

            const point = fromRender(
                render,
                canvasCorner(useInfoStore.getState().info?.canvas),
            );

            const next = writeViewParams(
                { ...point, zoom: this.viewport.scale.x },
                window.location.search,
            );
            if (next === window.location.search) return;

            /* The entry's own state is carried through rather than cleared.
             * A modal over the canvas is shown on a pushed entry marked as
             * ours (see @utils/history), and this fires the moment one opens -
             * passing null wiped the mark, and closing the modal then left the
             * entry behind instead of taking it off the stack. */
            window.history.replaceState(window.history.state, "", next);
        };

        /* Debounced rather than aligned to paint. The viewport emits "moved"
         * every frame of a drag or a decelerate, so a per-frame write would
         * issue ~60 same-document navigations a second - enough for Chrome to
         * start throttling them - and every intermediate position is noise.
         * Only where the camera comes to rest is worth sharing. */
        const schedule = debounce(sync, CAMERA_URL_DEBOUNCE_MS);

        this.viewport.on("moved", schedule);
        this.viewport.on("zoomed", schedule);
        this.cameraSync = schedule;

        /* A navigation writes a whole new URL and takes these params with it,
         * so the camera hangs them back on. Undebounced, unlike the stream a
         * drag produces: this is a single event, and the gap where the address
         * bar describes nothing is the thing being fixed. */
        this.urlSync = sync;
        bus.on("place:sync_url", sync);
    }

    /**
     * The current camera position, for the "copy link" control.
     *
     * A pixel coordinate, like everything else that goes into a URL - the
     * control feeds it straight to `viewParamsUrl`, and a link is worth
     * nothing if it stops pointing at the same artwork after the next
     * expansion.
     */
    public get view() {
        const center = this.viewport.center;
        const size = usePlaceStore.getState().image?.size;

        /* Clamped the same way watchCamera's sync() clamps before writing
         * the URL - there is no position-clamp plugin on the viewport, so
         * the camera can be panned outside the world bounds, and this used
         * to hand back the raw (possibly out-of-range) floored center. A
         * link copied while panned off the canvas named a coordinate
         * nothing could address. */
        const render = size
            ? {
                  x: clamp(Math.floor(center.x), 0, size.x - 1),
                  y: clamp(Math.floor(center.y), 0, size.y - 1),
              }
            : { x: Math.floor(center.x), y: Math.floor(center.y) };

        const point = fromRender(
            render,
            canvasCorner(useInfoStore.getState().info?.canvas),
        );

        return {
            ...point,
            zoom: this.viewport.scale.x,
        };
    }

    destroy() {
        window.removeEventListener("resize", this.onResize);
        bus.off("place:reload", this.onReload);
        bus.off("place:shift", this.onShift);
        bus.off("place:key_down", this.onZoomDown);
        bus.off("place:key_up", this.onZoomUp);
        usePickerStore.getState().unsubOnKeyboard();
        this.app.ticker.remove(this.onZoomTick);

        /* Left subscribed, this outlives the viewport it closes over and
         * pauses plugins on a destroyed one after the next remount. */
        this.unlisten?.();
        this.unlisten = null;

        if (this.cameraSync) {
            this.cameraSync.cancel();
            this.viewport.off("moved", this.cameraSync);
            this.viewport.off("zoomed", this.cameraSync);
        }

        if (this.urlSync) {
            bus.off("place:sync_url", this.urlSync);
            this.urlSync = undefined;
        }

        /* `{ children: true }` is what makes the subtree's own destroy() run.
         * Container.destroy only recurses when asked, and Application.destroy
         * forwards its *second* argument to the stage - so `app.destroy(true)`
         * alone tore down the renderer and nothing else, leaving every child's
         * bus listeners and store subscriptions alive across a remount.
         *
         * The viewport goes first and carries the option itself: destroying it
         * detaches it from the stage, so by the time app.destroy() runs there
         * is nothing left under the stage to recurse into.
         *
         * Deliberately not `texture: true`. PlaceOverlay.hide() parks the
         * shared Texture.WHITE on itself and PlaceNotice warns about the same
         * singletons - destroying those poisons every later mount. Each child
         * disposes the textures it actually created. */
        this.viewport.destroy({ children: true });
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
