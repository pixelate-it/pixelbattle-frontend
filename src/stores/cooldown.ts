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
    /**
     * @param until server's deadline, in the server's own clock.
     * @param serverNow `timestamp` from the same envelope. Given both, the
     * deadline is read as a duration rather than an absolute instant, which is
     * what makes it immune to clock skew between the two machines.
     */
    sync: (until: number, serverNow?: number) => void;
    cancel: () => void;
    update: () => void;
}

export const useCooldownStore = create<CooldownState>((set, get) => ({
    progress: 0,
    reqId: 0,
    until: 0,
    totalDuration: 0,
    /**
     * Whether a placement is still owed a wait.
     *
     * Asked of the deadline, never of `reqId`. The bar is animated on
     * requestAnimationFrame, and a frame handle answers "is a frame
     * scheduled" - which is the same question only while frames are actually
     * being delivered. A hidden tab stops delivering them, and so does a long
     * GC pause or a canvas that has been unmounted; the handle then stays set
     * for as long as that lasts, and the client goes on refusing placements
     * the server would have taken. `until` needs no frames to stay true.
     */
    hasCooldown() {
        return get().until > Date.now();
    },
    start: () => {
        const { info } = useInfoStore.getState();
        const { isStaff } = useProfileStore.getState();

        if (!info) return;

        const baseCooldown = isStaff() ? config.cooldown.staff : info.cooldown;

        /* averageRTT is -1 until the first pong lands. Adding that would make
         * the very first placement of a session guess *short*, which is the
         * one case that forces the server to correct us upwards. */
        const rtt = Math.max(0, useWebsocketStore.getState().averageRTT);

        const duration = config.cooldown.buffer + rtt + baseCooldown;

        get().sync(Date.now() + duration);
    },
    // Authoritative correction from the server (the pixel ack's or a
    // cooldown-rejection error's actual `until` timestamp). Only ever
    // extends the local countdown, never shortens it - the client must
    // never believe it's ready to place before the server actually is,
    // even if its own optimistic guess undershot the real value.
    sync: (until: number, serverNow?: number) => {
        /* The server sends absolute epoch ms from its own clock. Comparing
         * that against our Date.now() turns any skew between the two machines
         * into a phantom cooldown correction - a few hundred ms of drift is
         * ordinary, and the protocol's drift check tolerates seconds of it.
         * The envelope carries the server's send time, so take the difference
         * and re-anchor it locally. */
        if (serverNow !== undefined) until = Date.now() + (until - serverNow);

        const { reqId, until: currentUntil, totalDuration } = get();

        /* Whether a countdown is still owed, asked of the clock for the same
         * reason `hasCooldown` is. A deadline that ran out while no frames
         * were being delivered leaves the handle set but `currentUntil` in the
         * past, and the extend branch below would then grow `totalDuration` by
         * however long the countdown had already been over - stretching the
         * bar to span a wait that mostly already happened. */
        if (currentUntil > Date.now()) {
            if (until <= currentUntil) return;

            /* A countdown is already animating - grow the span rather than
             * restarting it, so the bar does not snap back to 0%. Note this
             * still lowers the raw elapsed/total ratio, since elapsed stays
             * put while the span grows; `update`'s monotonic clamp is what
             * turns that into a stall instead of a visible rewind. The running
             * rAF loop picks the new values up next frame. */
            set({
                until,
                totalDuration: totalDuration + (until - currentUntil),
            });
            return;
        }

        /* A countdown that expired unobserved can still have a frame pending
         * against the old deadline. Drop it rather than leaving it to fire
         * against the new one, which would read a `progress` belonging to the
         * span that just ended. */
        if (reqId) cancelAnimationFrame(reqId);

        const newTotalDuration = until - Date.now();
        if (newTotalDuration <= 0) {
            set({ progress: 0, reqId: 0, until: 0, totalDuration: 0 });
            return;
        }

        set({
            until,
            totalDuration: newTotalDuration,
            progress: 0,
            reqId: requestAnimationFrame(() => get().update()),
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
        const { until, totalDuration, reqId, progress: shown } = get();
        if (!reqId) return;

        const remaining = until - Date.now();

        if (remaining <= 0) {
            cancelAnimationFrame(reqId);
            set({ progress: 0, reqId: 0, until: 0, totalDuration: 0 });
            return;
        }

        const progress = Math.min(
            ((totalDuration - remaining) / totalDuration) * 100,
            100,
        );

        set({
            /* Monotonic within a countdown. When `sync` pushes the deadline
             * back it grows the span while elapsed time stays put, so the raw
             * ratio drops and the bar would visibly roll backwards. Holding
             * the previous value instead makes it pause until real progress
             * catches up - a stall reads as a stall, a rewind reads as a bug. */
            progress: Math.max(shown, progress),
            reqId: requestAnimationFrame(() => get().update()),
        });
    },
}));
