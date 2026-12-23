import { useEffect, useRef, useState } from "preact/hooks";
import { usePlaceStore, useKeyboardStore } from "@stores";
import { PlaceApp } from "@place-renderer";
import styles from "./index.module.css";

export function Place() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isLoading = usePlaceStore((state) => state.isLoading);
    const keyboard = useKeyboardStore();
    const [app, setApp] = useState<PlaceApp | null>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        // touch-action: none (set both in CSS here and by Pixi's own
        // EventSystem) should be enough per spec, but WebKit has a history
        // of not fully honoring it for sustained touch-drags on real
        // devices. Force it with a non-passive listener so the browser can
        // never claim the gesture as a native scroll/rubber-band/pinch-zoom
        // - JSX's onTouchMove would attach passively and couldn't do this.
        const preventDefault = (event: TouchEvent) => event.preventDefault();

        canvas.addEventListener("touchstart", preventDefault, {
            passive: false
        });
        canvas.addEventListener("touchmove", preventDefault, {
            passive: false
        });

        return () => {
            canvas.removeEventListener("touchstart", preventDefault);
            canvas.removeEventListener("touchmove", preventDefault);
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        let instance: PlaceApp | null = null;

        (async () => {
            try {
                instance = await PlaceApp.create(canvasRef);
            } catch (err) {
                // Pixi's own init (WebGL context creation, ...) can fail
                // outright - without this the rejection went unhandled, since
                // nothing awaits this IIFE.
                console.error("Failed to initialize the canvas", err);
                return;
            }

            if (cancelled || !instance) {
                instance?.destroy();
                return;
            }
            setApp(instance);
        })();

        keyboard.addEventListeners();
        keyboard.addIntegrations();

        return () => {
            cancelled = true;
            keyboard.removeEventListeners();
            keyboard.removeIntegrations();
            instance?.destroy();
            setApp(null);
        };
    }, []);

    useEffect(() => {
        if (isLoading || !app) return;
        app.load(usePlaceStore.getState());
    }, [isLoading, app]);

    return <canvas ref={canvasRef} className={styles.canvas}></canvas>;
}
