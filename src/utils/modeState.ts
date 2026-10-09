import type { ModeState } from "@proto";
import type { ModeLiveState } from "@interfaces";

/**
 * Flattens the wire's tagged union into the plain object the app works with.
 *
 * Same reasoning as `gameStatusFromProto`: protobuf shapes stay at the socket
 * boundary. A oneof arrives as `{ case, value }`, which every reader would
 * otherwise have to narrow before it could ask a question as simple as "what
 * colors does this season allow" - and every one of them would narrow it
 * slightly differently.
 *
 * A `case` this build does not know about is dropped rather than guessed at.
 * The id survives, and the id is what a client needs to say that a mode it
 * cannot describe is running.
 *
 * `serverNow` is the envelope's timestamp. The deadlines are in the server's
 * clock and the countdowns subtract this machine's `Date.now()`, so they are
 * moved onto this clock here - the proto asks for exactly that pairing. A
 * clock ninety seconds fast used to read an outbreak as "any second now"
 * while the server was still ninety seconds out.
 */
export function modeStateFromProto(
    state: ModeState,
    serverNow?: number,
): ModeLiveState {
    const live: ModeLiveState = { id: state.id };
    const skew = serverNow === undefined ? 0 : serverNow - Date.now();
    const local = (at: bigint | undefined) =>
        at === undefined ? null : Number(at) - skew;

    if (state.state.case === "palette")
        live.palette = { colors: [...state.state.value.colors] };

    if (state.state.case === "infection") {
        const { infected, respawnAt } = state.state.value;

        live.infection = {
            infected,
            /* Absent means the blot is alive, which is a different thing from
             * "no outbreak is due" and has to stay distinguishable - the
             * countdown is the mechanic. */
            respawnAt: local(respawnAt),
        };
    }

    if (state.state.case === "inflation") {
        const { side, maxSide, share, shrinkAt } = state.state.value;

        live.inflation = {
            side,
            maxSide,
            share,
            /* Absent means the share is holding, which is a different thing
               from "no cut is due" and has to stay distinguishable - the
               countdown is what a player reacts to. */
            shrinkAt: local(shrinkAt),
        };
    }

    return live;
}
