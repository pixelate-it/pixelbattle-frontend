import { Point } from "pixi.js";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createStore, get, set, del } from "idb-keyval";
import { AppImage, AppOverlay } from "@classes";

export interface StoredOverlay {
    imageName: string;
    position: Point;
    opacity: number;
    blob: Blob;
}

export enum OverlayViewMode {
    Single = 0,
    All,
    Nothing,
}

export interface OverlayState {
    overlays: Array<AppOverlay>;
    current: number;
    viewMode: OverlayViewMode;
    draggingMode: boolean;
    oldPosition: Point;

    isSet: () => boolean;

    addImage: (
        image: AppImage,
        imageName: string,
        position: Point,
    ) => Promise<void>;
    removeImage: () => void;
    prevImage: () => void;
    nextImage: () => void;
    nextMode: () => void;
    setOpacity: (opacity: number) => void;
    setPosition: (position: Point) => void;
    toggleDraggingMode: () => void;
    restoreOldPosition: () => void;
}

const store = createStore("pixelbattle", "overlays");

export const useOverlayStore = create<OverlayState>()(
    persist(
        (set, get) => ({
            overlays: [],
            current: -1,
            viewMode: 0,
            draggingMode: false,
            oldPosition: new Point(),
            isSet: () => {
                return get().current !== -1;
            },
            addImage: async (
                image: AppImage,
                imageName: string,
                position: Point,
            ) => {
                const state = get();
                set({
                    overlays: [
                        ...state.overlays,
                        new AppOverlay(image, imageName, position, image.blob!),
                    ],
                    current: state.overlays.length,
                });
            },
            removeImage: () => {
                const state = get();
                set({
                    overlays: [
                        ...state.overlays.filter((_, i, _1) => {
                            return i !== state.overlays.length - 1;
                        }),
                    ],
                    current: state.overlays.length - 2,
                });
            },
            prevImage: () => {
                const state = get();
                set({
                    current:
                        state.current > 0 ? state.current - 1 : state.current,
                });
            },
            nextImage: () => {
                const state = get();
                set({
                    current:
                        state.current < state.overlays.length - 1
                            ? state.current + 1
                            : state.current,
                });
            },
            nextMode: () => {
                const oldMode = get().viewMode;
                set({
                    viewMode:
                        oldMode + 1 === 3
                            ? 0
                            : ((oldMode + 1) as OverlayViewMode),
                });
            },
            setOpacity: (opacity: number) => {
                const state = get();
                state.overlays[state.current].opacity = opacity;
                set({ overlays: state.overlays });
            },
            setPosition: (position: Point) => {
                const state = get();
                state.overlays[state.current].position.set(
                    position.x,
                    position.y,
                );
                set({ overlays: state.overlays });
            },
            restoreOldPosition: () => {
                const state = get();
                state.overlays[state.current].position.set(
                    state.oldPosition.x,
                    state.oldPosition.y,
                );
                set({ overlays: state.overlays });
            },
            toggleDraggingMode: () => {
                const state = get();
                const currentOverlay = state.overlays[state.current];
                set({
                    draggingMode: !state.draggingMode,
                    oldPosition: currentOverlay.position.clone(),
                });
            },
        }),
        {
            name: "overlays",
            version: 1,
            storage: {
                getItem: async (name: string) => {
                    const value = await get(name, store);
                    return value ?? null;
                },
                setItem: async (
                    name: string,
                    value: { state: OverlayState; version?: number },
                ) => {
                    await set(
                        name,
                        {
                            version: value.version!,
                            state: {
                                overlays: value.state.overlays.map((o) =>
                                    o.toJSON(),
                                ),
                                current: value.state.current,
                                viewMode: value.state.viewMode,
                            },
                        },
                        store,
                    );
                },
                removeItem: async (name: string) => {
                    await del(name, store);
                },
            },
            onRehydrateStorage: () => async (state) => {
                if (!state) return;

                if (Array.isArray(state.overlays)) {
                    state.overlays = await Promise.all(
                        state.overlays.map(async (item) => {
                            return await AppOverlay.fromJSON(item);
                        }),
                    );
                } else {
                    state.overlays = [];
                }

                state.current = state.current ?? -1;
                state.viewMode = state.viewMode ?? 0;
            },
        },
    ),
);
