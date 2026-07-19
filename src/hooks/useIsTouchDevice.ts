import { useState } from "preact/hooks";

export function useIsTouchDevice() {
    const [isTouchDevice] = useState(
        () =>
            navigator.maxTouchPoints > 0 ||
            window.matchMedia("(pointer: coarse)").matches
    );

    return isTouchDevice;
}
