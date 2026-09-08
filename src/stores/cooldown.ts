import { create } from "zustand";
import { useInfoStore } from "./info";
import { useProfileStore } from "./profile";
import { usePickerStore } from "./picker";
import { config } from "@config";
import { useWebsocketStore } from "./websocket";

export interface SyncOptions {
    /**
     * Whether this deadline is allowed to pull the countdown *in* as well as
     * push it out.
     *
     * True only for a message that answers a placement we made - the
     * correlated pixel ack, or the cooldown error that refused it. Both are
     * the server's answer about this exact placement, so they are right in
     * either direction.
     *
     * Everything else (a deadline handed over on connect, anything
     * unsolicited) may only extend. A message that is not an answer cannot
     * know about a placement still in flight, and believing it would let the
     * client think it is ready before the server is.
     *
     * There is no sequence number guarding a late ack from an *earlier*
     * placement, because there cannot be one: the client refuses to place
     * while `hasCooldown()`, so a player has at most one placement
     * outstanding. Staff bypass the cooldown server-side and are therefore
     * never sent a deadline at all.
     */
    authoritative?: boolean;
}

export interface CooldownState {
    progress: number;
    reqId: number;
    until: number;
    /**
     * Clock time `progress` was last advanced to.
     *
     * The bar is integrated frame by frame rather than derived from a fixed
     * span, so it needs to know how much time each step covers - see
     * `advance`.
     */
    lastFrameAt: number;

    hasCooldown: () => boolean;

    start: () => void;
    /**
     * @param until server's deadline, in the server's own clock.
     * @param serverNow `timestamp` from the same envelope. Given both, the
     * deadline is read as a duration rather than an absolute instant, which is
     * what makes it immune to clock skew between the two machines.
     * @param options see `SyncOptions.authoritative`.
     */
    sync: (until: number, serverNow?: number, options?: SyncOptions) => void;
    cancel: () => void;
    update: () => void;
}

/** Nothing owed: no deadline, no frame pending, bar at zero. */
const IDLE = { progress: 0, reqId: 0, until: 0, lastFrameAt: 0 } as const;

/**
 * `progress` moved forward to `now`, aimed at the deadline currently in force.
 *
 *     p += (100 - p) * dt / remaining
 *
 * Read it as "cover the same fraction of what is left as this frame is of the
 * time that was left", which is what makes a deadline that moves show up as a
 * change of pace instead of a jump: `progress` is never recomputed from a
 * span, only advanced, so nothing can move it backwards or forwards on its
 * own.
 *
 * While the deadline holds still this is exactly the linear bar it replaces.
 * With `q = 100 - p` the step is `dq/q = -dt/remaining`, so `q` stays
 * proportional to `remaining` and `p = 100 * (1 - remaining / total)` - the
 * old `elapsed / total`, arrived at by integrating rather than by dividing.
 *
 * `remaining` is measured from the *previous* frame, not from `now`: the step
 * covers the interval that just elapsed, and dividing by what is left at the
 * end of it would overshoot (with the deadline one frame away, any dt would
 * land the bar on 100%).
 */
function advance(state: CooldownState, now: number): number {
    const remaining = state.until - state.lastFrameAt;
    if (remaining <= 0) return state.progress;

    // Clamped: a frame that straddles the deadline covers the wait, not more.
    const dt = Math.min(now - state.lastFrameAt, remaining);
    if (dt <= 0) return state.progress;

    return Math.min(
        state.progress + (100 - state.progress) * (dt / remaining),
        100,
    );
}

export const useCooldownStore = create<CooldownState>((set, get) => ({
    ...IDLE,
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
        const { isStaff, isModerator } = useProfileStore.getState();

        if (!info) return;

        /* Opt-in, Moderator+ only (re-checked here rather than trusted from
         * the toggle alone - see PickerState.isEnabled.bypassCooldown). No
         * deadline at all, not just a short one: staff already get
         * config.cooldown.staff by default below, and this is for a
         * moderator who deliberately wants to paint through several pixels
         * without even that buffer, e.g. clearing something reported. */
        if (
            isModerator() &&
            usePickerStore.getState().isEnabled.bypassCooldown
        ) {
            // Same teardown cancel() does - a rAF loop from a cooldown that
            // was still counting down when the toggle was flipped on must
            // not go on animating a bar this state no longer has.
            const { reqId } = get();
            if (reqId) cancelAnimationFrame(reqId);
            set(IDLE);
            return;
        }

        const baseCooldown = isStaff() ? config.cooldown.staff : info.cooldown;

        /* averageRTT is -1 until the first pong lands. Adding that would make
         * the very first placement of a session guess *short*, which is the
         * one case that forces the server to correct us upwards. */
        const rtt = Math.max(0, useWebsocketStore.getState().averageRTT);

        const duration = config.cooldown.buffer + rtt + baseCooldown;

        get().sync(Date.now() + duration);
    },
    sync: (until: number, serverNow?: number, options?: SyncOptions) => {
        /* The server sends absolute epoch ms from its own clock. Comparing
         * that against our Date.now() turns any skew between the two machines
         * into a phantom cooldown correction - a few hundred ms of drift is
         * ordinary, and the protocol's drift check tolerates seconds of it.
         * The envelope carries the server's send time, so take the difference
         * and re-anchor it locally. */
        if (serverNow !== undefined) until = Date.now() + (until - serverNow);

        const state = get();
        const now = Date.now();

        /* Whether a countdown is still owed, asked of the clock for the same
         * reason `hasCooldown` is. A deadline that ran out while no frames
         * were being delivered leaves the handle set but `until` in the past,
         * and re-aiming at it would resume a countdown that is already over. */
        if (state.until > now) {
            if (until === state.until) return;

            /* Only an answer to our own placement may shorten (see
             * SyncOptions). Anything else that comes in short is stale, or
             * describes a moment before the placement we are waiting on. */
            if (until < state.until && !options?.authoritative) return;

            // Authoritative, and it says the wait is already over.
            if (until <= now) {
                if (state.reqId) cancelAnimationFrame(state.reqId);
                set(IDLE);
                return;
            }

            /* Bring the bar up to now against the deadline that was in force
             * for that stretch, then re-aim. `progress` carries over
             * untouched, so the correction is a change of pace and never a
             * jump - in either direction. The running rAF loop picks the new
             * deadline up on its next frame. */
            set({
                until,
                progress: advance(state, now),
                lastFrameAt: now,
            });
            return;
        }

        /* A countdown that expired unobserved can still have a frame pending
         * against the old deadline. Drop it rather than leaving it to fire
         * against the new one. */
        if (state.reqId) cancelAnimationFrame(state.reqId);

        if (until <= now) {
            set(IDLE);
            return;
        }

        set({
            until,
            progress: 0,
            lastFrameAt: now,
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
        set(IDLE);
    },
    update: () => {
        const state = get();
        if (!state.reqId) return;

        const now = Date.now();

        if (state.until - now <= 0) {
            cancelAnimationFrame(state.reqId);
            set(IDLE);
            return;
        }

        set({
            progress: advance(state, now),
            lastFrameAt: now,
            reqId: requestAnimationFrame(() => get().update()),
        });
    },
}));
