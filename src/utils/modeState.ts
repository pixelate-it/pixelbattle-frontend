import type { ModeState } from "@proto";
import type { ModeLiveState } from "@interfaces";

/**
 * Flattens the wire's tagged union into the plain object the app works with.
 *
 * Same reasoning as `gameStatusFromProto`: protobuf shapes stay at the socket
 * boundary. A oneof arrives as `{ case, value }`, which every reader would
 * otherwise have to narrow before it could ask a question as simple as "what
 * colours does this season allow" - and every one of them would narrow it
 * slightly differently.
 *
 * A `case` this build does not know about is dropped rather than guessed at.
 * The id survives, and the id is what a client needs to say that a mode it
 * cannot describe is running.
 */
export function modeStateFromProto(state: ModeState): ModeLiveState {
    const live: ModeLiveState = { id: state.id };

    if (state.state.case === "palette")
        live.palette = { colors: [...state.state.value.colors] };

    if (state.state.case === "infection") {
        const { infected, respawnAt } = state.state.value;

        live.infection = {
            infected,
            /* Absent means the blot is alive, which is a different thing from
             * "no outbreak is due" and has to stay distinguishable - the
             * countdown is the mechanic. */
            respawnAt: respawnAt === undefined ? null : Number(respawnAt),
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
            shrinkAt: shrinkAt === undefined ? null : Number(shrinkAt),
        };
    }

    return live;
}
