import { MAX_INPUT_BYTES, hasLeadingZeroNibbles, sha256 } from "./sha256";

// The server drops the socket if the handshake isn't solved within 10s
// (pow.TIMEOUT), so there is nothing to gain from grinding past that - give up
// and let the connection report a failed handshake instead of leaving a worker
// spinning at full CPU behind a socket that is already gone.
const BUDGET_MS = 10_000;

const encoder = new TextEncoder();
const buffer = new Uint8Array(MAX_INPUT_BYTES);

function solve(challenge: string, difficulty: number) {
    // encodeInto truncates silently, which would quietly hash the wrong bytes.
    // A challenge is 32 hex characters and a nonce is at most a handful of
    // digits, so this is a guard against a protocol change, not a live case.
    const headroom = MAX_INPUT_BYTES - encoder.encode(challenge).length;
    if (headroom < 16) throw new RangeError("pow: challenge too long to solve");

    const deadline = Date.now() + BUDGET_MS;

    for (let nonce = 0; ; nonce++) {
        const { written } = encoder.encodeInto(`${challenge}${nonce}`, buffer);

        if (hasLeadingZeroNibbles(sha256(buffer, written), difficulty))
            return nonce.toString();

        // Checking the clock is far more expensive than a hash, so only look
        // every so often - 0xffff attempts is a few hundred milliseconds.
        if ((nonce & 0xffff) === 0xffff && Date.now() > deadline)
            throw new Error(
                "pow: gave up before the server's handshake window",
            );
    }
}

self.onmessage = ({ data }) => {
    try {
        self.postMessage({ nonce: solve(data.challenge, data.difficulty) });
    } catch (error) {
        self.postMessage({
            error: error instanceof Error ? error.message : String(error),
        });
    }
};
