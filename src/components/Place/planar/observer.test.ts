import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flushBeforePaint, requestPlaceFrame } from "@utils/placeFrame";

import { watchPlanarFrame } from "./observer";

describe("Planar observer mode", () => {
    let stop: () => void;
    let focused = true;
    let hidden = false;
    const draw = vi.fn();

    beforeEach(() => {
        vi.useFakeTimers();
        draw.mockReset();
        focused = true;
        hidden = false;

        vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
        vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);

        stop = watchPlanarFrame(draw);
    });

    afterEach(() => {
        stop();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    function traffic(ms: number) {
        const id = setInterval(requestPlaceFrame, 5);

        vi.advanceTimersByTime(ms);
        clearInterval(id);
    }

    it("leaves a static canvas asleep and limits a busy one after 15 seconds", () => {
        vi.advanceTimersByTime(15_000);
        expect(vi.getTimerCount()).toBe(0);
        expect(draw).not.toHaveBeenCalled();

        traffic(1000);
        expect(draw.mock.calls.length).toBeGreaterThanOrEqual(9);
        expect(draw.mock.calls.length).toBeLessThanOrEqual(10);

        vi.advanceTimersByTime(500);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("limits a visible second monitor and promotes a pending update on focus", () => {
        window.dispatchEvent(new Event("blur"));
        window.dispatchEvent(new Event("pointermove"));
        traffic(1000);
        expect(draw).toHaveBeenCalledTimes(5);

        window.dispatchEvent(new Event("focus"));
        vi.advanceTimersToNextFrame();
        expect(draw).toHaveBeenCalledTimes(6);

        traffic(100);
        expect(draw.mock.calls.length).toBeGreaterThan(10);
    });

    it.each(["pointermove", "pointerdown", "wheel", "keydown"])(
        "wakes on %s without generating a continuous animation",
        (type) => {
            vi.advanceTimersByTime(15_000);

            requestPlaceFrame();
            vi.advanceTimersToNextFrame();
            const flush = vi.fn();
            flushBeforePaint(flush);
            vi.advanceTimersByTime(20);
            expect(flush).not.toHaveBeenCalled();

            window.dispatchEvent(new Event(type));
            vi.advanceTimersToNextFrame();
            expect(flush).toHaveBeenCalledOnce();
            expect(draw).toHaveBeenCalledTimes(2);
            expect(vi.getTimerCount()).toBe(0);
        },
    );

    it("preserves the latest socket state without hidden timers or frames", () => {
        const flush = vi.fn();
        requestPlaceFrame();

        hidden = true;
        document.dispatchEvent(new Event("visibilitychange"));

        for (let i = 0; i < 100; i++) flushBeforePaint(flush);

        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(60_000);
        expect(draw).not.toHaveBeenCalled();

        hidden = false;
        document.dispatchEvent(new Event("visibilitychange"));
        vi.advanceTimersToNextFrame();

        expect(flush).toHaveBeenCalledOnce();
        expect(draw).toHaveBeenCalledOnce();
        expect(flush).toHaveBeenCalledBefore(draw);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("starts unfocused, stops a queued timer and releases its listeners", () => {
        stop();
        focused = false;
        stop = watchPlanarFrame(draw);

        requestPlaceFrame();
        vi.advanceTimersToNextFrame();
        requestPlaceFrame();
        vi.advanceTimersByTime(130);
        expect(draw).toHaveBeenCalledOnce();

        stop();
        window.dispatchEvent(new Event("focus"));
        expect(vi.getTimerCount()).toBe(0);
    });

    it("cancels the pending delay while preserving a socket flush on unmount", () => {
        const flush = vi.fn();
        window.dispatchEvent(new Event("blur"));

        requestPlaceFrame();
        vi.advanceTimersToNextFrame();
        flushBeforePaint(flush);

        hidden = true;
        document.dispatchEvent(new Event("visibilitychange"));
        expect(vi.getTimerCount()).toBe(0);

        stop();
        vi.advanceTimersToNextFrame();
        expect(flush).toHaveBeenCalledOnce();
        expect(draw).toHaveBeenCalledOnce();
    });
});
