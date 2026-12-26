import { useEffect, useRef, useState } from "preact/hooks";
import { usePlaceStore, useKeyboardStore } from "@stores";
import { PlaceApp } from "./planar/PlaceApp";
import styles from "./index.module.css";

export function Place() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isLoading = usePlaceStore((state) => state.isLoading);
    const keyboard = useKeyboardStore();
    const [app, setApp] = useState<PlaceApp | null>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        // WebKit can still claim sustained drags for scrolling despite
        // touch-action: none. Native non-passive listeners let us cancel it.
        const preventDefault = (event: TouchEvent) => event.preventDefault();

        canvas.addEventListener("touchstart", preventDefault, {
            passive: false,
        });
        canvas.addEventListener("touchmove", preventDefault, {
            passive: false,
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
                // A browser can refuse WebGL context creation.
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
