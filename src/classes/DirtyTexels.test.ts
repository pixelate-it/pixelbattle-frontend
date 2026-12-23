import { describe, expect, it, vi } from "vitest";
import { DirtyTexels } from "./DirtyTexels";

describe("dirty texel spans", () => {
    it("keeps opposite corners apart and joins nearby writes in any order", () => {
        const dirty = new DirtyTexels(1024, 1024 ** 2);
        const update = vi.fn();
        for (const i of [1024 ** 2 - 1, 21, 0, 3, 0]) dirty.add(i, i + 1);
        dirty.upload({ update });
        expect(update.mock.calls).toEqual([
            [0, 22],
            [1024 ** 2 - 1, 1024 ** 2],
        ]);
        dirty.reset();
        dirty.upload({ update });
        expect(update).toHaveBeenCalledTimes(2);
    });

    it("bounds submissions while preserving every write and large holes", () => {
        const dirty = new DirtyTexels(2048, 2048 ** 2);
        const update = vi.fn();
        const writes = Array.from(
            { length: 4000 },
            (_, i) => ((i * 1747) % 65536) + (i % 2) * 2 ** 21,
        );
        for (const i of writes) dirty.add(i, i + 1);
        dirty.upload({ update });
        expect(update.mock.calls.length).toBeLessThanOrEqual(24);
        for (const [a, b] of update.mock.calls)
            expect(b - a).toBeLessThanOrEqual(65536);
        expect(
            writes.every((i) =>
                update.mock.calls.some(([a, b]) => i >= a && i < b),
            ),
        ).toBe(true);
    });

    it("switches to a full upload when splitting costs more", () => {
        const dirty = new DirtyTexels(256, 65536);
        const update = vi.fn();
        dirty.add(1, 65535);
        dirty.upload({ update });
        expect(update.mock.calls).toEqual([[]]);
    });
});
