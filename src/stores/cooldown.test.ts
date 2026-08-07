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
            totalDuration: 0,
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

        /* The deadline moves later. Extending `until` and `totalDuration` by
         * the same amount holds elapsed time fixed while growing the span, so
         * elapsed/total drops - the visible backwards jump. */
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

        const { until, totalDuration } = useCooldownStore.getState();

        /* The server's clock runs 5s ahead of ours. Its `until` is 500ms after
         * the `timestamp` on the same envelope, so the real remaining time is
         * 500ms - the rest is skew and must not extend anything. */
        const serverNow = now + 5_000;
        useCooldownStore.getState().sync(serverNow + 500, serverNow);

        expect(useCooldownStore.getState().until).toBe(until);
        expect(useCooldownStore.getState().totalDuration).toBe(totalDuration);
    });

    it("survives an unmeasured RTT", () => {
        // averageRTT is -1 until the first pong lands.
        useWebsocketStore.setState({ averageRTT: -1 });
        useCooldownStore.getState().start();

        expect(
            useCooldownStore.getState().totalDuration,
        ).toBeGreaterThanOrEqual(1000);
    });

    it("ignores a sync that would shorten the countdown", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 1000);
        const { until, totalDuration } = useCooldownStore.getState();

        useCooldownStore.getState().sync(now + 500);

        expect(useCooldownStore.getState().until).toBe(until);
        expect(useCooldownStore.getState().totalDuration).toBe(totalDuration);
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
        expect(useCooldownStore.getState().totalDuration).toBe(0);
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

        expect(useCooldownStore.getState().totalDuration).toBe(1000);
        expect(useCooldownStore.getState().progress).toBe(0);
        expect(useCooldownStore.getState().hasCooldown()).toBe(true);
    });
});
