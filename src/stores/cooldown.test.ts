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
});
