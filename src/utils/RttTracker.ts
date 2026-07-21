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

        this.samples.push(lastRTT);
        if (this.samples.length > MAX_SAMPLES) this.samples.shift();

        const averageRTT = Math.round(
            this.samples.reduce((a, b) => a + b, 0) / this.samples.length
        );

        let jitter = 0;
        if (this.samples.length > 1) {
            let sumDiff = 0;
            for (let i = 1; i < this.samples.length; i++) {
                sumDiff += Math.abs(this.samples[i] - this.samples[i - 1]);
            }
            jitter = Math.round(sumDiff / (this.samples.length - 1));
        }

        return { lastRTT, averageRTT, jitter };
    }

    reset() {
        this.samples = [];
    }
}
