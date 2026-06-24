async function solve(challenge: string, difficulty: number) {
    const encoder = new TextEncoder();
    let nonce = 0;

    while (true) {
        const attempt = `${challenge}${nonce}`;
        const buffer = await crypto.subtle.digest(
            "SHA-256",
            encoder.encode(attempt)
        );

        if (checkDifficulty(new Uint8Array(buffer), difficulty)) {
            self.postMessage({ nonce: nonce.toString() });

            return;
        }
        nonce++;
    }
}

function checkDifficulty(hash: Uint8Array, difficulty: number) {
    const fullBytes = Math.floor(difficulty / 2);

    for (let i = 0; i < fullBytes; i++) {
        if (hash[i] !== 0) return false;
    }

    if (difficulty % 2) {
        if ((hash[fullBytes] & 0xf0) !== 0) return false;
    }

    return true;
}

self.onmessage = ({ data }) => solve(data.challenge, data.difficulty);
