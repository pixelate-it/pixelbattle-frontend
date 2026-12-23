import { afterEach, describe, expect, it, vi } from "vitest";
import {
    watchPlaceFrame,
    requestPlaceFrame,
    flushBeforePaint,
} from "./placeFrame";

describe("Place frame scheduling", () => {
    afterEach(() => vi.useRealTimers());

    it("flushes before rendering, coalesces invalidations and sleeps", () => {
        vi.useFakeTimers();
        const calls: string[] = [];
        const stop = watchPlaceFrame(() => calls.push("render"));
        const flush = () => {
            calls.push("flush");
            requestPlaceFrame();
        };
        requestPlaceFrame();
        flushBeforePaint(flush);
        flushBeforePaint(flush);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersToNextFrame();
        expect(calls).toEqual(["flush", "render"]);
        expect(vi.getTimerCount()).toBe(0);
        requestPlaceFrame();
        stop();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("finishes active animations and preserves a pending socket flush across unmount", () => {
        vi.useFakeTimers();
        const draw = vi.fn().mockImplementationOnce(requestPlaceFrame);
        const stop = watchPlaceFrame(draw);
        requestPlaceFrame();
        vi.advanceTimersToNextFrame();
        vi.advanceTimersToNextFrame();
        expect(draw).toHaveBeenCalledTimes(2);
        const flush = vi.fn();
        flushBeforePaint(flush);
        stop();
        vi.advanceTimersToNextFrame();
        expect(flush).toHaveBeenCalledTimes(1);
        expect(draw).toHaveBeenCalledTimes(2);
    });
});
