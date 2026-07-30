import { describe, it, expect } from "vitest";
import { MAX_INPUT_BYTES, hasLeadingZeroNibbles, sha256 } from "./sha256";

const encoder = new TextEncoder();

function hex(digest: Uint32Array): string {
    return Array.from(digest)
        .map((word) => (word >>> 0).toString(16).padStart(8, "0"))
        .join("");
}

async function reference(input: string): Promise<string> {
    const buffer = await crypto.subtle.digest("SHA-256", encoder.encode(input));

    return Array.from(new Uint8Array(buffer))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
}

function hash(input: string): string {
    const bytes = encoder.encode(input);

    return hex(sha256(bytes, bytes.length));
}

describe("sha256", () => {
    // The whole handshake rests on this matching the server's digest exactly -
    // a wrong hash here is every client failing proof-of-work, so pin it
    // against the platform implementation rather than against itself.
    it("matches crypto.subtle over the input lengths the solver produces", async () => {
        const inputs = [
            "",
            "a",
            "abc",
            "0123456789abcdef0123456789abcdef",
            "0123456789abcdef0123456789abcdef0",
            "0123456789abcdef0123456789abcdef4294967295",
            "x".repeat(MAX_INPUT_BYTES - 1),
            "x".repeat(MAX_INPUT_BYTES),
            // Multi-byte characters: length in bytes, not in characters.
            "приветик",
        ];

        for (const input of inputs) {
            expect(hash(input)).toBe(await reference(input));
        }
    });

    it("matches crypto.subtle on random inputs", async () => {
        for (let i = 0; i < 200; i++) {
            const length = Math.floor(Math.random() * (MAX_INPUT_BYTES + 1));
            const input = Array.from({ length }, () =>
                String.fromCharCode(33 + Math.floor(Math.random() * 94)),
            ).join("");

            expect(hash(input)).toBe(await reference(input));
        }
    });

    it("refuses an input that would not fit a single block", () => {
        const bytes = encoder.encode("x".repeat(MAX_INPUT_BYTES + 1));

        expect(() => sha256(bytes, bytes.length)).toThrow(RangeError);
    });
});

describe("hasLeadingZeroNibbles", () => {
    it("agrees with a leading-zero test on the hex digest", () => {
        const encoderInput = encoder.encode("pow");
        const digest = sha256(encoderInput, encoderInput.length);
        const text = hex(digest);

        for (let difficulty = 0; difficulty <= 12; difficulty++) {
            expect(hasLeadingZeroNibbles(digest, difficulty)).toBe(
                text.startsWith("0".repeat(difficulty)),
            );
        }
    });

    it("accepts any digest at difficulty 0", () => {
        const bytes = encoder.encode("anything");

        expect(hasLeadingZeroNibbles(sha256(bytes, bytes.length), 0)).toBe(
            true,
        );
    });

    it("finds a nonce whose digest actually satisfies the difficulty", () => {
        const challenge = "0123456789abcdef0123456789abcdef";
        const buffer = new Uint8Array(MAX_INPUT_BYTES);

        let nonce = 0;
        for (; nonce < 1_000_000; nonce++) {
            const { written } = encoder.encodeInto(
                `${challenge}${nonce}`,
                buffer,
            );
            if (hasLeadingZeroNibbles(sha256(buffer, written), 3)) break;
        }

        expect(hash(`${challenge}${nonce}`).startsWith("000")).toBe(true);
    });
});
