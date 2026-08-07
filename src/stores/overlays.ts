import { Point } from "pixi.js";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createStore, get, set, del } from "idb-keyval";
import { AppImage, AppOverlay } from "@classes";
import { canvasOrigin, toCanonical } from "@utils";
import { useInfoStore } from "./info";

/**
 * Persisted schema version for the overlay store.
 *
 * 1 -> 2: `position` became canonical rather than local. A stencil outlives
 * canvas expansions, and a local position stops naming the same spot the
 * moment one happens (see `@utils/canonical`).
 */
export const OVERLAY_STORE_VERSION = 2;

export interface StoredOverlay {
    imageName: string;
    /**
     * Canonical position of the stencil's top-left corner, from
     * `OVERLAY_STORE_VERSION` 2 on. The pixi sprite converts it to a local one
     * for rendering and back on drop; nothing in between should hold the local
     * value.
     */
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
    removeAll: () => void;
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
            /* The one on screen, which is not the same thing as the last one
             * added: this used to drop `overlays.length - 1` whatever was
             * selected, so deleting the stencil you were looking at removed a
             * different one and left yours where it was. */
            removeImage: () => {
                const state = get();
                const overlays = state.overlays.filter(
                    (_, index) => index !== state.current,
                );

                set({
                    overlays,
                    /* Holds its place in the list where it can, so removing one
                     * of several leaves you on its neighbour rather than back
                     * at the beginning. -1 when nothing is left, which is what
                     * the panel reads as "no stencil". */
                    current: Math.min(state.current, overlays.length - 1),
                    draggingMode: false,
                });
            },
            /* All of them, for a long press on that same button - the palette's
             * delete already works this way, and this is the same gesture. */
            removeAll: () => {
                set({ overlays: [], current: -1, draggingMode: false });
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
                const currentOverlay = state.overlays[state.current];
                if (!currentOverlay) return;

                currentOverlay.position.set(
                    state.oldPosition.x,
                    state.oldPosition.y,
                );
                set({ overlays: state.overlays });
            },
            /* Guarded because `current` is -1 whenever there is no stencil, and
             * the buttons that call this outlive the overlay they belong to by
             * a frame or two - reading position off `undefined` threw out of a
             * pointer handler, which leaves the drag mode half-entered and the
             * canvas holding a paused viewport plugin. */
            toggleDraggingMode: () => {
                const state = get();
                const currentOverlay = state.overlays[state.current];
                if (!currentOverlay) {
                    if (state.draggingMode) set({ draggingMode: false });
                    return;
                }

                set({
                    draggingMode: !state.draggingMode,
                    oldPosition: currentOverlay.position.clone(),
                });
            },
        }),
        {
            name: "overlays",
            version: OVERLAY_STORE_VERSION,
            /**
             * Reads a version 1 payload, whose positions are local.
             *
             * The origin those positions were saved against is not recorded
             * anywhere, so the only thing to do is assume the current one -
             * which is right for anyone who last used the app since the most
             * recent expansion, i.e. nearly everyone, and wrong in exactly the
             * case that is already broken today. A stencil saved before an
             * expansion is sitting in the wrong place right now; this does not
             * make it worse.
             *
             * A season that has never been expanded has a zero origin, so for
             * the current one this is the identity - which is why landing the
             * change before the next expansion means no user ever meets the
             * lossy path.
             */
            migrate: (persisted, version) => {
                /* What comes out of idb is the partial the storage adapter
                 * above wrote - overlays/current/viewMode, and each overlay a
                 * plain object rather than an AppOverlay. Cast through
                 * `unknown` to say so: zustand types this as the full state,
                 * and onRehydrateStorage is what makes it one. */
                const state = persisted as unknown as {
                    overlays?: StoredOverlay[];
                };

                if (version >= OVERLAY_STORE_VERSION)
                    return persisted as OverlayState;

                const origin = canvasOrigin(
                    useInfoStore.getState().info?.canvas,
                );

                for (const overlay of state.overlays ?? []) {
                    if (!overlay?.position) continue;

                    const canonical = toCanonical(overlay.position, origin);

                    /* Assigned rather than `.set()`: what comes back out of
                     * idb is a plain object, not a Point - AppOverlay.fromJSON
                     * is what turns it into one, and that runs after this. */
                    overlay.position = canonical as Point;
                }

                return persisted as OverlayState;
            },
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
