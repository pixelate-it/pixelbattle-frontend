/* What the worker says when it runs out of budget, shared so the socket can
 * tell running out of time - retried, since the server closes with `TRY_AGAIN`
 * for it - from a challenge that could not be solved at all. */
export const POW_TIMEOUT_MESSAGE =
    "pow: gave up before the server's handshake window";

export function isPowTimeout(error: unknown): boolean {
    return error instanceof Error && error.message === POW_TIMEOUT_MESSAGE;
}
