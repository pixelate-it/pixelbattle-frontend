// A synchronous SHA-256 for the proof-of-work solver.
//
// `crypto.subtle.digest` is async, and awaiting it once per nonce costs a
// promise round-trip per attempt - a few tens of thousands of hashes a second,
// which is not enough to finish a difficulty-5 challenge (16^5 = ~1M expected
// hashes) inside the server's 10s handshake window. This runs a few hundred
// thousand a second with no scheduling overhead at all.
//
// Only the single-block case is implemented, because the only thing hashed
// here is a 32-character challenge with a nonce appended. `MAX_INPUT_BYTES` is
// the largest message that still fits one block alongside SHA-256's 9 bytes of
// mandatory padding; callers must check their input against it.

export const MAX_INPUT_BYTES = 55;

const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

// Reused across calls: the solver runs this in a tight loop, and allocating a
// message schedule and a digest per attempt is most of the cost.
const w = new Uint32Array(64);
const digest = new Uint32Array(8);

/**
 * Hashes the first `length` bytes of `bytes` (at most `MAX_INPUT_BYTES`).
 *
 * Returns the digest as eight big-endian words, in a buffer that is reused by
 * the next call - read what you need before hashing again.
 */
export function sha256(bytes: Uint8Array, length: number): Uint32Array {
    if (length > MAX_INPUT_BYTES)
        throw new RangeError(`sha256: input longer than ${MAX_INPUT_BYTES}`);

    w.fill(0);

    for (let i = 0; i < length; i++)
        w[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);

    // The mandatory 1 bit after the message, then the length in bits as the
    // last word of the block.
    w[length >> 2] |= 0x80 << (24 - (length % 4) * 8);
    w[15] = length * 8;

    for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 =
            ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 =
            ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);

        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }

    let a = 0x6a09e667;
    let b = 0xbb67ae85;
    let c = 0x3c6ef372;
    let d = 0xa54ff53a;
    let e = 0x510e527f;
    let f = 0x9b05688c;
    let g = 0x1f83d9ab;
    let h = 0x5be0cd19;

    for (let i = 0; i < 64; i++) {
        const s1 =
            ((e >>> 6) | (e << 26)) ^
            ((e >>> 11) | (e << 21)) ^
            ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + s1 + ch + K[i] + w[i]) | 0;
        const s0 =
            ((a >>> 2) | (a << 30)) ^
            ((a >>> 13) | (a << 19)) ^
            ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (s0 + maj) | 0;

        h = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
    }

    digest[0] = (0x6a09e667 + a) | 0;
    digest[1] = (0xbb67ae85 + b) | 0;
    digest[2] = (0x3c6ef372 + c) | 0;
    digest[3] = (0xa54ff53a + d) | 0;
    digest[4] = (0x510e527f + e) | 0;
    digest[5] = (0x9b05688c + f) | 0;
    digest[6] = (0x1f83d9ab + g) | 0;
    digest[7] = (0x5be0cd19 + h) | 0;

    return digest;
}

/**
 * Whether the digest starts with `difficulty` zero nibbles - the exact same
 * test as the server's `hash.startsWith("0".repeat(difficulty))` on the hex
 * digest, without materialising the hex.
 */
export function hasLeadingZeroNibbles(
    digest: Uint32Array,
    difficulty: number,
): boolean {
    for (let i = 0; i < difficulty; i++) {
        const nibble = (digest[i >> 3] >>> (28 - (i & 7) * 4)) & 0xf;
        if (nibble !== 0) return false;
    }

    return true;
}
