async function solve(challenge: string, difficulty: number) {
    const prefix = "0".repeat(difficulty);
    let nonce = 0;

    while (true) {
        const attempt = `${challenge}${nonce}`;
        const buffer = await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(attempt)
        );
        const hash = Array.from(new Uint8Array(buffer))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");

        if (hash.startsWith(prefix)) {
            self.postMessage({ nonce: nonce.toString() });
            return;
        }
        nonce++;
    }
}

self.onmessage = ({ data }) => solve(data.challenge, data.difficulty);
