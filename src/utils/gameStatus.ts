import { GameStatus as ProtoGameStatus } from "@proto";
import { GameStatus } from "@interfaces";

/**
 * The two enums do NOT share numbering and must never be cast into each other.
 *
 * `GameStatus` mirrors the backend's database enum, which the REST API sends
 * verbatim and which starts at Scheduled = 0. The protobuf enum has to reserve
 * 0 for UNSPECIFIED (proto3 requires it), so every wire value is shifted by
 * one. This map is the only sanctioned crossing between them.
 */
const FROM_PROTO: Record<ProtoGameStatus, GameStatus | undefined> = {
    [ProtoGameStatus.UNSPECIFIED]: undefined,
    [ProtoGameStatus.SCHEDULED]: GameStatus.Scheduled,
    [ProtoGameStatus.RUNNING]: GameStatus.Running,
    [ProtoGameStatus.ENDED]: GameStatus.Ended,
    [ProtoGameStatus.CANCELLED]: GameStatus.Cancelled,
};

export function gameStatusFromProto(
    status: ProtoGameStatus | undefined,
): GameStatus | undefined {
    if (status === undefined) return undefined;

    return FROM_PROTO[status];
}
