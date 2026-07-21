import { describe, it, expect } from "vitest";
import { RttTracker } from "./RttTracker";

describe("RttTracker", () => {
    it("reports lastRTT as the elapsed time and averageRTT equal to it for a single sample", () => {
        const tracker = new RttTracker();

        const metrics = tracker.record(1000, 1120);

        expect(metrics.lastRTT).toBe(120);
        expect(metrics.averageRTT).toBe(120);
        expect(metrics.jitter).toBe(0);
    });

    it("averages across samples and tracks jitter as the mean absolute delta", () => {
        const tracker = new RttTracker();

        tracker.record(0, 100); // 100
        tracker.record(0, 120); // 120, |120-100| = 20
        const metrics = tracker.record(0, 90); // 90, |90-120| = 30

        expect(metrics.lastRTT).toBe(90);
        expect(metrics.averageRTT).toBe(Math.round((100 + 120 + 90) / 3));
        expect(metrics.jitter).toBe(Math.round((20 + 30) / 2));
    });

    it("keeps only the most recent 5 samples", () => {
        const tracker = new RttTracker();

        for (const rtt of [10, 20, 30, 40, 50, 60]) {
            tracker.record(0, rtt);
        }
        const metrics = tracker.record(0, 70);

        // window is [30, 40, 50, 60, 70] once the 6th+ sample pushes the oldest out
        expect(metrics.averageRTT).toBe(
            Math.round((30 + 40 + 50 + 60 + 70) / 5)
        );
    });

    it("resets accumulated samples", () => {
        const tracker = new RttTracker();

        tracker.record(0, 500);
        tracker.reset();
        const metrics = tracker.record(0, 40);

        expect(metrics.averageRTT).toBe(40);
        expect(metrics.jitter).toBe(0);
    });
});
