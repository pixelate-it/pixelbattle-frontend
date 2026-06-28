import { createStore, set } from "idb-keyval";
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

type OverlayData = {
    imageName: string;
    position: { x: number; y: number };
    opacity: number;
    blob: string;
};

interface OldOverlaysState {
    overlays: Array<OverlayData>;
    current: number;
    viewMode: OverlayViewMode;
}

async function stringToBlob(str: string): Promise<Blob> {
    const fetchResponse = await fetch(str);
    return fetchResponse.blob();
}

const store = createStore("pixelbattle", "overlays");

export class OverlaysMigration {
    static check(): boolean {
        const oldOverlays = localStorage.getItem("overlays");

        return typeof oldOverlays === "string";
    }

    static async migrate() {
        const oldOverlays = localStorage.getItem("overlays");

        try {
            const parsed = JSON.parse(oldOverlays!) as {
                state: OldOverlaysState;
                version: any;
            };

            if (parsed) {
                const overlays = await Promise.all(
                    parsed.state.overlays.map(async (v) => ({
                        ...v,
                        blob: await stringToBlob(v.blob)
                    }))
                );

                set(
                    "overlays",
                    {
                        version: 1,
                        state: {
                            overlays,
                            current: parsed.state.current,
                            viewMode: parsed.state.viewMode
                        }
                    },
                    store
                );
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
