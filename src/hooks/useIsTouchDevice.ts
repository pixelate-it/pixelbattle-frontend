import { useState } from "preact/hooks";
import { isTouchDevice } from "@utils";

export function useIsTouchDevice() {
    const [touch] = useState(isTouchDevice);

    return touch;
}
