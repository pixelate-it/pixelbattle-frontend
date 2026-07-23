import { create } from "zustand";
import { useInfoStore } from "./info";
import { useProfileStore } from "./profile";
import { config } from "@config";
import { useWebsocketStore } from "./websocket";

export interface CooldownState {
    progress: number;
    reqId: number;
    until: number;
    totalDuration: number;

    hasCooldown: () => boolean;

    start: () => void;
    sync: (until: number) => void;
    cancel: () => void;
    update: () => void;
}

export const useCooldownStore = create<CooldownState>((set, get) => ({
    progress: 0,
    reqId: 0,
    until: 0,
    totalDuration: 0,
    hasCooldown() {
        return get().reqId !== 0;
    },
    start: () => {
        const { info } = useInfoStore.getState();
        const { isStaff } = useProfileStore.getState();

        if (!info) return;

        const baseCooldown = isStaff() ? config.cooldown.staff : info.cooldown;
        const duration =
            config.cooldown.buffer +
            useWebsocketStore.getState().averageRTT +
            baseCooldown;

        get().sync(Date.now() + duration);
    },
    // Authoritative correction from the server (the pixel ack's or a
    // cooldown-rejection error's actual `until` timestamp). Only ever
    // extends the local countdown, never shortens it - the client must
    // never believe it's ready to place before the server actually is,
    // even if its own optimistic guess undershot the real value.
    sync: (until: number) => {
        const { reqId, until: currentUntil, totalDuration } = get();

        if (reqId) {
            if (until <= currentUntil) return;

            // A countdown is already animating - grow the total span by the
            // same amount the deadline moved instead of restarting the bar,
            // so already-elapsed progress isn't lost and the UI doesn't snap
            // back to 0%. The running rAF loop picks this up next frame.
            set({
                until,
                totalDuration: totalDuration + (until - currentUntil)
            });
            return;
        }

        const newTotalDuration = until - Date.now();
        if (newTotalDuration <= 0) {
            set({ progress: 0, reqId: 0, until: 0, totalDuration: 0 });
            return;
        }

        set({
            until,
            totalDuration: newTotalDuration,
            progress: 0,
            reqId: requestAnimationFrame(() => get().update())
        });
    },
    // Stops the countdown outright - used when a placement is known to have
    // never reached the server (send timed out or the connection dropped
    // before an ack came back), so there's no authoritative `until` to sync
    // to. Must NOT be called for a server-confirmed rejection (e.g. a real
    // cooldown error) - that path already has a real `until` and goes
    // through `sync`, which is what should win.
    cancel: () => {
        const { reqId } = get();
        if (reqId) cancelAnimationFrame(reqId);
        set({ progress: 0, reqId: 0, until: 0, totalDuration: 0 });
    },
    update: () => {
        const { until, totalDuration, reqId } = get();
        if (!reqId) return;

        const remaining = until - Date.now();

        if (remaining <= 0) {
            cancelAnimationFrame(reqId);
            set({ progress: 0, reqId: 0, until: 0, totalDuration: 0 });
            return;
        }

        const progress = Math.min(
            ((totalDuration - remaining) / totalDuration) * 100,
            100
        );

        set({
            progress,
            reqId: requestAnimationFrame(() => get().update())
        });
    }
}));
