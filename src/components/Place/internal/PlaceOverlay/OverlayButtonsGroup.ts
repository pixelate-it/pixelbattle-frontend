import { Container } from "pixi.js";
import { OverlayButton } from "./OverlayButton";
import { useOverlayStore } from "@stores";

export class OverlayButtonsGroup extends Container {
    agreeButton: OverlayButton;
    cancelButton: OverlayButton;
    constructor() {
        super();
        this.interactiveChildren = true;
        this.agreeButton = new OverlayButton(
            "images/icons/agree-button.min.svg",
            0,
            () => {
                const state = useOverlayStore.getState();
                setTimeout(() => state.toggleDraggingMode(), 50);
            },
        );
        this.addChild(this.agreeButton);
        this.cancelButton = new OverlayButton(
            "images/icons/cancel-button.min.svg",
            6,
            () => {
                const state = useOverlayStore.getState();
                state.restoreOldPosition();
                setTimeout(() => state.toggleDraggingMode(), 50);
            },
        );
        this.addChild(this.cancelButton);
    }
}
