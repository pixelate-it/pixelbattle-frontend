import { useEffect, useRef } from "preact/hooks";
import { usePlaceStore, useKeyboardStore, useProfileStore } from "@stores";
import { PlaceApp } from "./internal";
import styles from "./index.module.css";

export function Place() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isLoading = usePlaceStore((state) => state.isLoading);
    const isProfileInitialized = useProfileStore(
        (state) => state.isInitialized
    );
    const keyboard = useKeyboardStore();

    useEffect(() => {
        if (isLoading || !isProfileInitialized) return;

        PlaceApp.create(canvasRef, usePlaceStore.getState());
        keyboard.addEventListeners();

        return () => {
            keyboard.removeEventListeners();
        };
    }, [isLoading, isProfileInitialized]);

    return <canvas ref={canvasRef} className={styles.canvas}></canvas>;
}
