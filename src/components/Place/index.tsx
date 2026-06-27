import { useEffect, useRef } from "preact/hooks";
import { usePlaceStore, useKeyboardStore } from "@stores";
import { PlaceApp } from "./internal";
import styles from "./index.module.css";

export function Place() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isLoading = usePlaceStore((state) => state.isLoading);
    const keyboard = useKeyboardStore();

    useEffect(() => {
        if (isLoading) return;

        let instance: PlaceApp | null = null;

        (async () => {
            instance = await PlaceApp.create(
                canvasRef,
                usePlaceStore.getState()
            );
        })();

        keyboard.addEventListeners();
        keyboard.addIntegrations();

        return () => {
            keyboard.removeEventListeners();
            keyboard.removeIntegrations();

            instance?.destroy();
        };
    }, [isLoading]);

    return <canvas ref={canvasRef} className={styles.canvas}></canvas>;
}
