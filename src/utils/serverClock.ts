/**
 * The server's clock, as last seen on the socket.
 *
 * Offset by one-way latency, and in the useful direction: an envelope stamped
 * at server time T arrives a little after T, so "now" read through this is the
 * stamp of the newest frame that could have arrived by now - exactly the bound
 * a snapshot has to cover for whatever this client dropped up to this moment.
 */
let offset: number | null = null;

/** Records an envelope's `timestamp` (server ms) as of its receipt. */
export function noteServerTime(serverNow: number) {
    if (serverNow > 0) offset = serverNow - Date.now();
}

/** The server's "now", or undefined before the socket has said anything. */
export function serverNow(): number | undefined {
    return offset === null ? undefined : Date.now() + offset;
}
