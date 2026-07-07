import { usePaletteStore } from "@stores";
import { AppColor } from "@classes";
import styles from "./index.module.css";
import { useRef } from "preact/hooks";

interface ColorSelectProps {
    color: AppColor;
    selected: AppColor;
}

export const ColorSelect = ({ color, selected }: ColorSelectProps) => {
    const palette = usePaletteStore();
    const ref = useRef<HTMLInputElement>(null);

    const handlePointerDown = (event: React.PointerEvent<HTMLInputElement>) => {
        const target = event.currentTarget;
        const startX = event.clientX;

        target.setPointerCapture(event.pointerId);

        document.body.style.userSelect = "none";

        const handlePointerMove = (moveEvent: PointerEvent) => {
            const dx = moveEvent.clientX - startX;

            if (ref.current) {
                ref.current.style.transform = `translate(${dx}px)`;
                ref.current.style.zIndex = "99";
            }
        };

        const handlePointerUp = (upEvent: PointerEvent) => {
            target.releasePointerCapture(event.pointerId);
            document.body.style.userSelect = "";
            target.removeEventListener("pointermove", handlePointerMove);
            target.removeEventListener("pointerup", handlePointerUp);
            const dx = upEvent.clientX - startX;
            if (ref.current) {
                const width = ref.current.clientWidth;
                const colorsWidths = dx / width;
                palette.moveColor(color, colorsWidths);
                ref.current.style.transform = `translate(0)`;
                ref.current.style.zIndex = "0";
            }
        };

        target.addEventListener("pointermove", handlePointerMove);
        target.addEventListener("pointerup", handlePointerUp);
    };

    return (
        <input
            ref={ref}
            type="radio"
            name="palette"
            value={color.toHex()}
            className={styles.color}
            style={{
                backgroundColor: color.toHex()
            }}
            key={color.toHex()}
            checked={color.equals(selected)}
            onChange={() => palette.setCurrentColor(color)}
            onPointerDown={handlePointerDown}
        />
    );
};
