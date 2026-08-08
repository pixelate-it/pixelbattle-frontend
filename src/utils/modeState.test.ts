import { describe, it, expect } from "vitest";
import { create } from "@bufbuild/protobuf";
import { ModeStateSchema } from "@proto";
import { modeStateFromProto } from "./modeState";

describe("modeStateFromProto", () => {
    it("flattens the palette branch", () => {
        const state = create(ModeStateSchema, {
            id: "palette",
            state: { case: "palette", value: { colors: [1, 2, 3] } }
        });

        expect(modeStateFromProto(state)).toEqual({
            id: "palette",
            palette: { colors: [1, 2, 3] }
        });
    });

    /* Absent means the blot is alive, which is not the same as "no outbreak is
       due" - the countdown is the mechanic, so the two have to stay apart. */
    it("reads a missing respawn deadline as a living blot", () => {
        const state = create(ModeStateSchema, {
            id: "infection",
            state: { case: "infection", value: { infected: 12 } }
        });

        expect(modeStateFromProto(state)).toEqual({
            id: "infection",
            infection: { infected: 12, respawnAt: null }
        });
    });

    it("carries the respawn deadline when there is one", () => {
        const state = create(ModeStateSchema, {
            id: "infection",
            state: {
                case: "infection",
                value: { infected: 0, respawnAt: 1_700_000_000_000n }
            }
        });

        expect(modeStateFromProto(state).infection).toEqual({
            infected: 0,
            respawnAt: 1_700_000_000_000
        });
    });

    /* A mode with nothing to say is still a mode that is running, and the id
       alone is what tells a connected client so. */
    it("keeps a mode that publishes nothing", () => {
        const state = create(ModeStateSchema, { id: "decay" });

        expect(modeStateFromProto(state)).toEqual({ id: "decay" });
    });
});
