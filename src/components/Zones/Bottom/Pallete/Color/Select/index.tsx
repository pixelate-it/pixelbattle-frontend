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
        const container = target.parentElement!;
        const startX = event.clientX;
        const startY = event.clientY;

        target.setPointerCapture(event.pointerId);

        const elementRect = target.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();

        document.body.style.userSelect = "none";
        const minDx = containerRect.left - elementRect.left;
        const maxDx = containerRect.right - elementRect.right;
        const minDy = containerRect.top - elementRect.top;
        const maxDy = containerRect.bottom - elementRect.bottom;

        const handlePointerMove = (moveEvent: PointerEvent) => {
            let dx = moveEvent.clientX - startX;
            let dy = moveEvent.clientY - startY;

            dx = Math.min(Math.max(dx, minDx), maxDx);
            dy = Math.min(Math.max(dy, minDy), maxDy);

            if (ref.current) {
                ref.current.style.transform = `translate(${dx}px)`;
                ref.current.style.zIndex = "99";
            }
        };

        const windowBlur = () => {
            target.removeEventListener("pointermove", handlePointerMove);
            target.removeEventListener("pointerup", handlePointerUp);
            ref.current!.style.transform = `translate(0)`;
            ref.current!.style.zIndex = "0";
            window.removeEventListener("blur", windowBlur);
        };

        const inverseRound = (value: number) =>
            value > 0 ? Math.floor(value) : Math.ceil(value);

        const handlePointerUp = (upEvent: PointerEvent) => {
            target.releasePointerCapture(event.pointerId);
            document.body.style.userSelect = "";
            target.removeEventListener("pointermove", handlePointerMove);
            target.removeEventListener("pointerup", handlePointerUp);
            window.removeEventListener("blur", windowBlur);
            let dx = upEvent.clientX - startX;
            let dy = upEvent.clientY - startY;

            dx = Math.min(Math.max(dx, minDx), maxDx);
            dy = Math.min(Math.max(dy, minDy), maxDy);

            console.log(dx, dy);
            if (ref.current) {
                const width = ref.current.clientWidth;
                const colorsWidths = dx / width;
                palette.moveColor(color, colorsWidths);
            }
            if (ref.current) {
                ref.current.style.transform = `translate(0)`;
                ref.current.style.zIndex = "0";
            }
        };

        target.addEventListener("pointermove", handlePointerMove);
        target.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("blur", windowBlur);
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
