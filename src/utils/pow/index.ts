import PowWorker from "./worker.ts?worker";

export function solvePoW(
    challenge: string,
    difficulty: number
): Promise<string> {
    return new Promise((resolve, reject) => {
        const worker = new PowWorker();

        worker.postMessage({ challenge, difficulty });

        worker.onmessage = ({ data }) => {
            if (data.error) reject(new Error(data.error));
            else resolve(data.nonce);

            worker.terminate();
        };

        worker.onerror = (error) => {
            reject(error);
            worker.terminate();
        };
    });
}
