// Fixed storage, independent of canvas size and the length of a WS burst.
// Pixi splits a range into up to three WebGL uploads (head, rows, tail).
const MAX_SPANS = 24;
const MERGE_GAP = 64;

interface UploadTarget {
    update(start?: number, end?: number): void;
}

/** Sorted half-open texel ranges, valid until the synchronous update ends. */
export class DirtyTexels {
    private readonly starts = new Uint32Array(MAX_SPANS + 1);
    private readonly ends = new Uint32Array(MAX_SPANS + 1);
    private count = 0;

    constructor(
        private readonly width: number,
        private readonly size: number,
    ) {}

    get changed() {
        return this.count !== 0;
    }

    reset() {
        this.count = 0;
    }

    all() {
        this.count = 1;
        this.starts[0] = 0;
        this.ends[0] = this.size;
    }

    add(start: number, end: number) {
        const { starts, ends } = this;
        let i = this.count;
        while (i && starts[i - 1] > start) i--;
        if (i && ends[i - 1] >= start) {
            if (ends[i - 1] >= end) return;
            i--;
        } else if (
            i &&
            start - ends[i - 1] <= MERGE_GAP &&
            Math.floor((ends[i - 1] - 1) / this.width) ===
                Math.floor(start / this.width)
        ) {
            i--;
        }
        let j = i;
        while (
            j < this.count &&
            (starts[j] <= end ||
                (starts[j] - end <= MERGE_GAP &&
                    Math.floor((end - 1) / this.width) ===
                        Math.floor(starts[j] / this.width)))
        ) {
            start = Math.min(start, starts[j]);
            end = Math.max(end, ends[j]);
            j++;
        }
        if (j !== i + 1) {
            starts.copyWithin(i + 1, j, this.count);
            ends.copyWithin(i + 1, j, this.count);
            this.count += 1 + i - j;
        }
        starts[i] = start;
        ends[i] = end;
        if (this.count > MAX_SPANS) this.mergeClosest();
    }

    // Keep the large gaps, even when a cluster spills over the span budget.
    private mergeClosest() {
        const { starts, ends, count } = this;
        let best = 1;
        for (let i = 2; i < count; i++) {
            if (starts[i] - ends[i - 1] < starts[best] - ends[best - 1])
                best = i;
        }
        starts.copyWithin(best, best + 1, count);
        ends.copyWithin(best - 1, best, count);
        this.count--;
    }

    // A tall brush or fill can occupy dozens of short runs in consecutive
    // rows. Once the budget is exhausted, submit each such cluster as one
    // span. Retain gaps of a row or more between unrelated clusters.
    private compactRows() {
        let out = 0;
        for (let i = 1; i < this.count; i++) {
            if (this.starts[i] - this.ends[out] >= this.width) {
                this.starts[++out] = this.starts[i];
            }
            this.ends[out] = this.ends[i];
        }
        this.count = out + 1;
    }

    upload(target: UploadTarget) {
        if (this.count === MAX_SPANS) this.compactRows();
        const { starts, ends, count, size, width } = this;
        let bytes = 0;
        let calls = 0;
        for (let i = 0; i < count; i++) {
            const start = starts[i],
                end = ends[i];
            bytes += (end - start) * 4;
            const first = Math.ceil(start / width);
            const last = Math.floor(end / width);
            calls +=
                first > last
                    ? 1
                    : Number(start % width !== 0) +
                      Number(first < last) +
                      Number(end % width !== 0);
        }
        // Approximate submission overhead in bytes, not a time guarantee.
        if (bytes + (calls - 1) * 1024 >= size * 4) {
            target.update();
            return;
        }
        for (let i = 0; i < count; i++) target.update(starts[i], ends[i]);
    }
}
