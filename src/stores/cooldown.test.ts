import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { GameStatus } from "@interfaces";
import { useCooldownStore } from "./cooldown";
import { useInfoStore } from "./info";
import { useWebsocketStore } from "./websocket";

describe("useCooldownStore", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        useCooldownStore.setState({
            progress: 0,
            reqId: 0,
            until: 0,
            lastFrameAt: 0,
        });
        useInfoStore.setState({
            info: {
                id: "1",
                name: "test",
                status: GameStatus.Running,
                ended: false,
                cooldown: 1000,
                online: 0,
                startsAt: 0,
                endsAt: null,
                startedAt: 0,
                endedAt: null,
                canvas: { width: 10, height: 10 },
            },
        });
        useWebsocketStore.setState({ averageRTT: 0 });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("does not reset progress to 0 when an authoritative sync extends an in-flight countdown", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        // let the bar advance partway
        vi.advanceTimersByTime(400);
        vi.setSystemTime(now + 400);
        useCooldownStore.getState().update();

        const progressBefore = useCooldownStore.getState().progress;
        expect(progressBefore).toBeGreaterThan(0);

        // server corrects the deadline slightly later than our local guess -
        // this must not snap the bar back to 0%.
        useCooldownStore.getState().sync(now + 1050);

        expect(useCooldownStore.getState().progress).toBe(progressBefore);
        expect(useCooldownStore.getState().reqId).not.toBe(0);
    });

    it("never rolls the bar backwards after an extending sync", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        vi.setSystemTime(now + 400);
        useCooldownStore.getState().update();
        const progressBefore = useCooldownStore.getState().progress;

        /* The deadline moves later. The bar is integrated rather than derived
         * from a span, so `progress` carries over untouched and only the pace
         * changes - there is nothing left to jump. */
        useCooldownStore.getState().sync(now + 1400);
        useCooldownStore.getState().update();

        expect(useCooldownStore.getState().progress).toBeGreaterThanOrEqual(
            progressBefore,
        );
    });

    it("treats the server deadline as relative, so clock skew cannot correct it", () => {
        const now = Date.now();
        useWebsocketStore.setState({ averageRTT: 240 });
        useCooldownStore.getState().start();

        const { until } = useCooldownStore.getState();

        /* The server's clock runs 5s ahead of ours. Its `until` is 500ms after
         * the `timestamp` on the same envelope, so the real remaining time is
         * 500ms - the rest is skew and must not extend anything. */
        const serverNow = now + 5_000;
        useCooldownStore.getState().sync(serverNow + 500, serverNow);

        expect(useCooldownStore.getState().until).toBe(until);
    });

    it("survives an unmeasured RTT", () => {
        const now = Date.now();
        // averageRTT is -1 until the first pong lands.
        useWebsocketStore.setState({ averageRTT: -1 });
        useCooldownStore.getState().start();

        expect(useCooldownStore.getState().until).toBeGreaterThanOrEqual(
            now + 1000,
        );
    });

    it("ignores an unsolicited sync that would shorten the countdown", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);
        const { until } = useCooldownStore.getState();

        useCooldownStore.getState().sync(now + 500);

        expect(useCooldownStore.getState().until).toBe(until);
    });

    it("starts a fresh countdown at 0% when nothing is currently running", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        expect(useCooldownStore.getState().progress).toBe(0);
        expect(useCooldownStore.getState().hasCooldown()).toBe(true);
    });

    it("cancel stops an in-flight countdown and resets state to not-on-cooldown", () => {
        useCooldownStore.getState().sync(Date.now() + 1000);
        expect(useCooldownStore.getState().hasCooldown()).toBe(true);

        useCooldownStore.getState().cancel();

        expect(useCooldownStore.getState().hasCooldown()).toBe(false);
        expect(useCooldownStore.getState().progress).toBe(0);
        expect(useCooldownStore.getState().until).toBe(0);
    });

    it("cancel is a no-op when nothing is running", () => {
        expect(useCooldownStore.getState().hasCooldown()).toBe(false);

        useCooldownStore.getState().cancel();

        expect(useCooldownStore.getState().hasCooldown()).toBe(false);
    });

    /* The bar runs on requestAnimationFrame, which a hidden tab stops
     * delivering - as does a long GC pause, or a canvas that has been
     * unmounted. The countdown has to expire on the clock regardless, or the
     * client sits there refusing placements the server would have taken.
     *
     * `update` is deliberately never called here: that *is* the frame that
     * never came. */
    it("expires on the clock even when no frame is ever delivered", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);
        expect(useCooldownStore.getState().hasCooldown()).toBe(true);

        vi.setSystemTime(now + 1001);

        expect(useCooldownStore.getState().hasCooldown()).toBe(false);
    });

    /* The other half of asking the clock: a countdown that ran out unobserved
     * still holds its frame handle, so "is one running?" must not be read off
     * that either. Extending against a deadline already in the past would grow
     * the span by however long it had been over - here a 1s wait would render
     * as a 5s one. */
    it("starts a fresh span after a countdown expired unobserved", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        // the deadline passes with no frame to notice, and then some
        vi.setSystemTime(now + 5000);
        useCooldownStore.getState().sync(now + 6000);

        expect(useCooldownStore.getState().until).toBe(now + 6000);
        expect(useCooldownStore.getState().progress).toBe(0);
        expect(useCooldownStore.getState().hasCooldown()).toBe(true);
    });

    /* The bar is integrated frame by frame rather than derived from a fixed
     * span, which is what lets the deadline move without the bar jumping. This
     * is the proof that the generalisation did not change the ordinary case:
     * with the deadline held still it is the same linear ramp as before. */
    it("is linear in elapsed time while the deadline holds still", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        for (const [at, expected] of [
            [250, 25],
            [500, 50],
            [750, 75],
        ] as const) {
            vi.setSystemTime(now + at);
            useCooldownStore.getState().update();

            expect(useCooldownStore.getState().progress).toBeCloseTo(
                expected,
                6,
            );
        }
    });

    it("lets an authoritative sync pull the deadline in", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        useCooldownStore
            .getState()
            .sync(now + 500, undefined, { authoritative: true });

        expect(useCooldownStore.getState().until).toBe(now + 500);
    });

    /* The whole point of integrating the bar. A season mode that discounts the
     * cooldown makes the server's answer *shorter* than the guess we made
     * before it had a say - and a bar computed as elapsed/total would leap
     * forward the moment the correction landed. */
    it("absorbs a shortening correction as pace, not as a jump", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        vi.setSystemTime(now + 400);
        useCooldownStore.getState().update();
        const before = useCooldownStore.getState().progress;
        expect(before).toBeCloseTo(40, 6);

        // Server: it is actually over at +700, not +1000.
        useCooldownStore
            .getState()
            .sync(now + 700, undefined, { authoritative: true });

        expect(useCooldownStore.getState().progress).toBe(before);

        // ...and it still lands on 100% exactly at the new deadline.
        vi.setSystemTime(now + 700);
        useCooldownStore.getState().update();
        expect(useCooldownStore.getState().hasCooldown()).toBe(false);
        expect(useCooldownStore.getState().progress).toBe(0);
    });

    it("ends the countdown when an authoritative sync says the wait is over", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        useCooldownStore
            .getState()
            .sync(now - 1, undefined, { authoritative: true });

        expect(useCooldownStore.getState().hasCooldown()).toBe(false);
        expect(useCooldownStore.getState().progress).toBe(0);
        expect(useCooldownStore.getState().reqId).toBe(0);
    });

    /* A frame that straddles the deadline covers the wait and no more. Without
     * the clamp the step overshoots and `progress` reads above 100%, which the
     * <progress> element renders as a full bar that then stays full. */
    it("does not overshoot when a frame lands past the deadline", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);

        vi.setSystemTime(now + 999);
        useCooldownStore.getState().update();

        expect(useCooldownStore.getState().progress).toBeLessThanOrEqual(100);
    });
});
