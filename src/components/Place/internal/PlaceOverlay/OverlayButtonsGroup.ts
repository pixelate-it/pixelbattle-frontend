import { Container } from "pixi.js";
import { OverlayButton } from "./OverlayButton";
import { useOverlayStore } from "@stores";

export class OverlayButtonsGroup extends Container {
    agreeButton: OverlayButton;
    cancelButton: OverlayButton;
    constructor() {
        super();
        this.interactiveChildren = true;
        // Immediate, now that OverlayButton swallows the press: these used to
        // wait 50ms so the stencil's own pointerup - which writes the dragged
        // position - could not land after the mode had already been left.
        // Absolute paths, not relative - see OverlayDragArrows' own note.
        this.agreeButton = new OverlayButton(
            "/images/icons/agree-button.min.svg",
            0,
            () => useOverlayStore.getState().toggleDraggingMode(),
        );
        this.addChild(this.agreeButton);
        this.cancelButton = new OverlayButton(
            "/images/icons/cancel-button.min.svg",
            6,
            () => {
                const state = useOverlayStore.getState();
                state.restoreOldPosition();
                state.toggleDraggingMode();
            },
        );
        this.addChild(this.cancelButton);
    }
}
