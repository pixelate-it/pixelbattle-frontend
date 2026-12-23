import { Point } from "@classes/Point";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createStore, get, set, del } from "idb-keyval";
import { AppImage } from "@classes/AppImage";
import { AppOverlay } from "@classes/AppOverlay";
import { canvasCorner, fromRender } from "@utils";
import { useInfoStore } from "./info";

/**
 * Persisted schema version for the overlay store.
 *
 * 1 -> 2: `position` became the pixel's own coordinate rather than a position
 * in the rendered image. A stencil outlives canvas expansions, and a render
 * position stops naming the same spot the moment one happens (see
 * `@utils/coordinates`).
 *
 * The migration still reads correctly after the coordinate change: it was
 * `local - origin` and is now `render + corner`, and the corner is the origin
 * negated, so it computes the same number it always did.
 */
export const OVERLAY_STORE_VERSION = 2;

export interface StoredOverlay {
    imageName: string;
    /**
     * The stencil's top-left corner, as a pixel coordinate, from
     * `OVERLAY_STORE_VERSION` 2 on. The pixi sprite converts it to a render
     * position on the way out and back on drop; nothing in between should hold
     * the render value.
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
    /** How they were shown before being hidden - see `toggleVisible`. */
    lastViewMode: OverlayViewMode;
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
    /**
     * The next stencil, wrapping round at the end.
     *
     * Separate from `nextImage`, which stops at the last one: the arrows are a
     * position in a list and running off the end of one is meant to feel like
     * a wall, but a keybind is a cycle - a player leaning on it to compare two
     * stencils should not have to notice which end they are at.
     */
    cycleImage: () => void;
    /**
     * Hides the stencils, or brings back whichever way they were shown.
     *
     * Not the same as stepping the view mode: `nextMode` cycles Single -> All
     * -> Nothing, so getting them off screen and back is two or three presses
     * and lands on a mode nobody asked for. Someone checking their drawing
     * against the canvas underneath does that constantly.
     */
    toggleVisible: () => void;
    nextMode: () => void;
    setOpacity: (opacity: number) => void;
    setPosition: (position: Point) => void;
    toggleDraggingMode: () => void;
    /**
     * Selects a stencil directly and enters dragging mode on it in one step.
     *
     * What a long-press on a stencil that is not already current needs, in
     * All view mode - `toggleDraggingMode` only flips the *current* one's
     * dragging state, so calling it after switching `current` out from under
     * it would, half the time, turn an already-active drag off instead of
     * handing it to the stencil that was actually pressed.
     */
    pickUp: (index: number) => void;
    restoreOldPosition: () => void;
}

const store = createStore("pixelbattle", "overlays");

export const useOverlayStore = create<OverlayState>()(
    persist(
        (set, get) => ({
            overlays: [],
            current: -1,
            viewMode: 0,
            lastViewMode: OverlayViewMode.Single,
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
            cycleImage: () => {
                const state = get();
                if (!state.overlays.length) return;

                set({ current: (state.current + 1) % state.overlays.length });
            },
            toggleVisible: () => {
                const { viewMode, lastViewMode } = get();

                if (viewMode !== OverlayViewMode.Nothing) {
                    set({
                        lastViewMode: viewMode,
                        viewMode: OverlayViewMode.Nothing,
                    });
                    return;
                }

                /* Back to how they were being shown, not to a fixed mode: a
                 * player with one stencil out of six is showing Single on
                 * purpose, and All would bury the canvas under the other
                 * five. */
                set({ viewMode: lastViewMode });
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
                // Persisted, so a NaN here would outlive the reload too.
                if (!Number.isFinite(opacity)) return;

                const state = get();
                state.overlays[state.current].opacity = Math.min(
                    Math.max(Math.round(opacity), 0),
                    100,
                );
                set({ overlays: [...state.overlays] });
            },
            setPosition: (position: Point) => {
                const state = get();
                state.overlays[state.current].position.set(
                    position.x,
                    position.y,
                );
                set({ overlays: [...state.overlays] });
            },
            restoreOldPosition: () => {
                const state = get();
                const currentOverlay = state.overlays[state.current];
                if (!currentOverlay) return;

                currentOverlay.position.set(
                    state.oldPosition.x,
                    state.oldPosition.y,
                );
                set({ overlays: [...state.overlays] });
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
            pickUp: (index: number) => {
                const state = get();
                const overlay = state.overlays[index];
                if (!overlay) return;

                set({
                    current: index,
                    draggingMode: true,
                    oldPosition: overlay.position.clone(),
                });
            },
        }),
        {
            name: "overlays",
            version: OVERLAY_STORE_VERSION,
            /**
             * Keeps what the page already has when the stored copy finally
             * arrives.
             *
             * Hydration is not instant here: `getItem` opens idb and decodes a
             * blob per stencil, and a version 1 payload additionally waits on
             * `/game` inside `migrate`. The paste listener is global and live
             * from mount (`useUploadImage`), so a stencil can be added inside
             * that window - and zustand's default merge is
             * `{ ...current, ...persisted }`, which puts the stored `overlays`
             * straight over it. The stencil vanished from the panel, and since
             * a non-migrating hydrate writes nothing back, the next unrelated
             * overlay action re-serialized the reverted list and took it out of
             * idb as well.
             *
             * Deciding on `overlays.length` rather than a `hasHydrated` gate
             * keeps the stored copy authoritative for the ordinary load, where
             * the page has nothing of its own to lose.
             */
            merge: (persisted, current) =>
                current.overlays.length
                    ? current
                    : { ...current, ...(persisted as Partial<OverlayState>) },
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
            migrate: async (persisted, version) => {
                /* Runs after getItem below, so these are real AppOverlays with
                 * real Points - not the plain objects idb handed back. Cast
                 * through `unknown` only because zustand types the argument as
                 * the whole state while getItem returns the persisted slice. */
                const state = persisted as unknown as {
                    overlays?: AppOverlay[];
                };

                if (version >= OVERLAY_STORE_VERSION)
                    return persisted as OverlayState;

                /* This runs as soon as idb's getItem resolves, which is
                 * typically well before bootstrap()'s own fetchInfo() has -
                 * reading the corner synchronously read a season that has
                 * been expanded as though it never had been, and this only
                 * ever runs once per stencil (the version bump), so a wrong
                 * corner here was permanent: the next read is already v2 and
                 * never migrates again. */
                await useInfoStore.getState().whenSettled();

                const corner = canvasCorner(
                    useInfoStore.getState().info?.canvas,
                );

                for (const overlay of state.overlays ?? []) {
                    if (!overlay?.position) continue;

                    const point = fromRender(overlay.position, corner);

                    /* `.set()` rather than assignment: the position is a Point
                     * by now, and replacing it with a plain object would leave
                     * every later `.clone()`/`.set()` on it throwing. */
                    overlay.position.set(point.x, point.y);
                }

                return persisted as OverlayState;
            },
            storage: {
                /**
                 * Reads the stored payload and turns each overlay back into an
                 * `AppOverlay` before handing it over.
                 *
                 * The decoding lives here, and not in `onRehydrateStorage`,
                 * because zustand **awaits getItem and does not await the
                 * rehydration callback**. Decoding there meant `set()` had
                 * already published the plain objects idb returned and
                 * `hasHydrated` was already true while the conversion was still
                 * in flight, which cost two things:
                 *
                 * - anything writing to the store in that window reached
                 *   `setItem` below and threw `o.toJSON is not a function`, so
                 *   the write was lost - reachable by hand from the overlay
                 *   panel (next/remove/opacity) right after a reload.
                 * - anything *reading* a stencil found an object with no
                 *   methods; `pickColorAt` calls `getPixel` on one.
                 *
                 * A version migration turned the race into a certainty: persist
                 * calls `setItem()` itself the moment it has migrated, which is
                 * before the callback runs at all.
                 *
                 * Decoding here also means the store is published once, already
                 * correct, instead of being mutated in place afterwards - which
                 * no subscriber was told about.
                 */
                getItem: async (name: string) => {
                    const value = await get(name, store);
                    if (!value) return null;

                    const stored: StoredOverlay[] = Array.isArray(
                        value.state?.overlays,
                    )
                        ? value.state.overlays
                        : [];

                    const decoded = await Promise.allSettled(
                        stored.map((item) => AppOverlay.fromJSON(item)),
                    );

                    const overlays: AppOverlay[] = [];
                    for (const [index, result] of decoded.entries()) {
                        if (result.status === "fulfilled") {
                            overlays.push(result.value);
                            continue;
                        }

                        /* Settled rather than all(): a single stencil whose
                         * blob no longer decodes drops itself, instead of
                         * rejecting the read and taking every other stencil
                         * the player had with it. */
                        console.error(
                            `Dropping unreadable overlay "${stored[index]?.imageName}":`,
                            result.reason,
                        );
                    }

                    return {
                        version: value.version,
                        state: {
                            ...value.state,
                            overlays,
                            /* Clamped, since a dropped stencil can leave this
                             * pointing past the end of the list. -1 when
                             * nothing survived, which is what the panel reads
                             * as "no stencil". */
                            current: Math.min(
                                value.state?.current ?? -1,
                                overlays.length - 1,
                            ),
                            viewMode: value.state?.viewMode ?? 0,
                        },
                    };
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
        },
    ),
);
