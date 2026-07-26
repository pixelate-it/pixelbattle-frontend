import { describe, it, expect } from "vitest";
import { GameStatus as ProtoGameStatus } from "@proto";
import { GameStatus } from "@interfaces";
import { gameStatusFromProto } from "./gameStatus";

describe("gameStatusFromProto", () => {
    it("maps every wire value onto its domain counterpart", () => {
        expect(gameStatusFromProto(ProtoGameStatus.SCHEDULED)).toBe(
            GameStatus.Scheduled,
        );
        expect(gameStatusFromProto(ProtoGameStatus.RUNNING)).toBe(
            GameStatus.Running,
        );
        expect(gameStatusFromProto(ProtoGameStatus.ENDED)).toBe(
            GameStatus.Ended,
        );
        expect(gameStatusFromProto(ProtoGameStatus.CANCELLED)).toBe(
            GameStatus.Cancelled,
        );
    });

    it("treats UNSPECIFIED and a missing value as unknown", () => {
        expect(gameStatusFromProto(ProtoGameStatus.UNSPECIFIED)).toBe(
            undefined,
        );
        expect(gameStatusFromProto(undefined)).toBe(undefined);
    });

    // The whole reason this map exists: proto3 forces a zero UNSPECIFIED, so
    // the numbering is off by one from the database enum and a plain cast
    // would silently report "scheduled" as "running".
    it("does not pass values through unchanged", () => {
        expect(gameStatusFromProto(ProtoGameStatus.RUNNING)).not.toBe(
            ProtoGameStatus.RUNNING as unknown as GameStatus,
        );
    });
});
