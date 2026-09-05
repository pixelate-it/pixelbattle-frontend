import PowWorker from "./worker.ts?worker";

/**
 * Solves the connection handshake's proof-of-work off the main thread.
 *
 * `signal` is not optional in spirit: the worker hashes flat out until it finds
 * a nonce or spends its whole budget, and a challenge is worthless the moment
 * the socket that asked for it is gone. A flapping connection - a wake-up
 * racing a scheduled retry, the capped backoff on a bad network - otherwise
 * leaves every abandoned attempt still grinding alongside the live one, which
 * on a phone is several cores held at 100% for a handshake nobody will read.
 */
export function solvePoW(
    challenge: string,
    difficulty: number,
    signal?: AbortSignal,
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason);

        const worker = new PowWorker();

        const stop = () => {
            signal?.removeEventListener("abort", onAbort);
            worker.terminate();
        };

        const onAbort = () => {
            stop();
            reject(signal!.reason);
        };

        signal?.addEventListener("abort", onAbort, { once: true });

        worker.postMessage({ challenge, difficulty });

        worker.onmessage = ({ data }) => {
            if (data.error) reject(new Error(data.error));
            else resolve(data.nonce);

            stop();
        };

        worker.onerror = (error) => {
            reject(error);
            stop();
        };
    });
}
