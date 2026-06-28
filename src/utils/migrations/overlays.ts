import type { AppOverlay } from "@classes";
import { indexedDBStorage } from "@utils/indexedDB";
import type { Point } from "pixi.js";

export interface StoredOverlay {
    imageName: string;
    position: Point;
    opacity: number;
    blob: string;
}

export enum OverlayViewMode {
    Single = 0,
    All,
    Nothing
}

interface OldOverlaysState {
    overlays: Array<AppOverlay>;
    current: number;
    viewMode: OverlayViewMode;
}

export default class OverlaysMigration {
    static check(): boolean {
        const oldOverlays = localStorage.getItem("overlays");

        return oldOverlays !== undefined;
    }

    static migrate() {
        const oldOverlays = localStorage.getItem("overlays");

        try {
            const parsed = JSON.parse(oldOverlays!);
            if (parsed) {
                indexedDBStorage.setItem("overlays", JSON.stringify(parsed));
                localStorage.removeItem("overlays");
            }
        } catch (e) {
            console.error(
                "Can't migrate overlays from old version storage to new"
            );
            console.error(e);
        }
    }
}
