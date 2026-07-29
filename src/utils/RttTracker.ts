import { mean, takeRight, windowed } from "es-toolkit";

export interface RttMetrics {
    lastRTT: number;
    averageRTT: number;
    jitter: number;
}

const MAX_SAMPLES = 5;

export class RttTracker {
    private samples: number[] = [];

    record(sentAt: number, receivedAt = Date.now()): RttMetrics {
        const lastRTT = receivedAt - sentAt;

        this.samples = takeRight([...this.samples, lastRTT], MAX_SAMPLES);

        /* Jitter is the average gap between consecutive round trips, so the
         * samples are walked as adjacent pairs: [[s0,s1],[s1,s2],...]. A single
         * sample has no pairs, and mean([]) is NaN - hence the length check
         * rather than letting it reach the metrics on the bus. */
        const steps = windowed(this.samples, 2).map(([a, b]) =>
            Math.abs(b - a),
        );

        return {
            lastRTT,
            averageRTT: Math.round(mean(this.samples)),
            jitter: steps.length ? Math.round(mean(steps)) : 0,
        };
    }

    reset() {
        this.samples = [];
    }
}
