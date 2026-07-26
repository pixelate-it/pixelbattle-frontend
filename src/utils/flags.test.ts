import { describe, it, expect } from "vitest";
import { FlagsGenerator, badges } from "@shared";

type Sample = "A" | "B" | "C";

describe("FlagsGenerator", () => {
    const flags = new FlagsGenerator<Sample>(["A", "B", "C"]);

    it("assigns bits by position", () => {
        expect([...flags.bits.values()]).toEqual([1n, 2n, 4n]);
        expect(flags.all).toEqual(["A", "B", "C"]);
    });

    it("round-trips a set of flags", () => {
        expect(flags.encode(["A", "C"])).toBe("5");
        expect(flags.decode("5")).toEqual(["A", "C"]);
    });

    it("decodes in bit order regardless of how it was encoded", () => {
        expect(flags.decode(flags.encode(["C", "A"]))).toEqual(["A", "C"]);
    });

    it("adds and removes without disturbing its neighbours", () => {
        const withB = flags.add("5", "B");
        expect(flags.decode(withB)).toEqual(["A", "B", "C"]);

        expect(flags.decode(flags.remove(withB, "A"))).toEqual(["B", "C"]);
        // Removing something that isn't set is a no-op, not a toggle.
        expect(flags.remove("5", "B")).toBe("5");
    });

    it("answers has() per flag", () => {
        expect(flags.has("5", "A")).toBe(true);
        expect(flags.has("5", "B")).toBe(false);
        expect(flags.has("", "A")).toBe(false);
    });

    it("reads an empty or malformed value as no flags", () => {
        // Rendered straight from whatever the database holds - a bad row must
        // not throw its way into the profile view.
        expect(flags.decode("")).toEqual([]);
        expect(flags.decode("not a number")).toEqual([]);
        expect(flags.has("not a number", "A")).toBe(false);
    });

    it("keeps positions stable when a flag is retired", () => {
        // `null` holds the slot, so everything after it keeps its bit and
        // every value already stored keeps its meaning.
        const retired = new FlagsGenerator<Sample>(["A", null, "C"]);

        expect(retired.bits.get("C")).toBe(4n);
        expect(retired.decode("5")).toEqual(["A", "C"]);
        expect(retired.all).toEqual(["A", "C"]);
    });

    it("survives a bitfield past Number's safe range", () => {
        const wide = new FlagsGenerator<"HIGH">([
            ...Array<null>(60).fill(null),
            "HIGH",
        ]);

        const encoded = wide.encode(["HIGH"]);
        expect(encoded).toBe((1n << 60n).toString());
        expect(wide.decode(encoded)).toEqual(["HIGH"]);
    });
});

describe("badges", () => {
    it("keeps the bit values the field was persisted with", () => {
        expect(badges.bits.get("DEVELOPER")).toBe(1n);
        expect(badges.bits.get("MODERATOR")).toBe(2n);
        expect(badges.bits.get("SPONSOR")).toBe(4n);
        expect(badges.bits.get("ACTIVE")).toBe(8n);
    });

    it("decodes a stored value", () => {
        expect(badges.decode("9")).toEqual(["DEVELOPER", "ACTIVE"]);
    });
});
