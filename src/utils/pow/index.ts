import PowWorker from "./worker.ts?worker";

export function solvePoW(
    challenge: string,
    difficulty: number
): Promise<string> {
    return new Promise((resolve, reject) => {
        const worker = new PowWorker();

        worker.postMessage({ challenge, difficulty });

        worker.onmessage = ({ data }) => {
            resolve(data.nonce);
            worker.terminate();
        };

        worker.onerror = (error) => {
            reject(error);
            worker.terminate();
        };
    });
}
