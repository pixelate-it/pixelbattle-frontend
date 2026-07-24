import { useState, useEffect } from "preact/hooks";
import { useCooldownStore, useSettingsStore } from "@stores";
import { useIsTouchDevice } from "@hooks";
import styles from "./index.module.css";

export function Cooldown() {
    const cooldown = useCooldownStore();
    const settings = useSettingsStore();
    const isTouchDevice = useIsTouchDevice();

    // Defensive: never allow "cursor" mode on a touch-capable device, even
    // if a stale value is already persisted in localStorage.
    const cooldownPosition = isTouchDevice
        ? "bottom"
        : settings.cooldownPosition;
    const hasCooldown = cooldown.hasCooldown();

    const [pointer, setPointer] = useState<{ x: number; y: number } | null>(
        null
    );

    // Tracked for as long as cursor mode is selected, not just while a
    // cooldown is active - placing a pixel doesn't itself move the pointer,
    // so if tracking only started once hasCooldown flipped true, a
    // placement made without moving the mouse afterward would have no
    // fresh position to show and fall back to the bottom position.
    useEffect(() => {
        if (cooldownPosition !== "cursor") {
            setPointer(null);
            return;
        }

        const handlePointerMove = (event: PointerEvent) =>
            setPointer({ x: event.clientX, y: event.clientY });

        window.addEventListener("pointermove", handlePointerMove);
        return () =>
            window.removeEventListener("pointermove", handlePointerMove);
    }, [cooldownPosition]);

    if (!hasCooldown) return null;

    // Until the first pointermove after entering cursor mode, fall back to
    // the normal in-flow position rather than flashing at a stale spot.
    const floating = cooldownPosition === "cursor" && pointer !== null;

    return (
        <div
            className={`${styles.wrapper} ${floating ? styles.floating : ""}`}
            style={
                floating
                    ? { left: `${pointer!.x}px`, top: `${pointer!.y}px` }
                    : undefined
            }
        >
            <progress
                className={styles.progress}
                value={cooldown.progress}
                max="100"
            ></progress>
            <p className={styles.label}>{cooldown.progress.toFixed(0)}%</p>
        </div>
    );
}
