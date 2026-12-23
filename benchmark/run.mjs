// Run from the frontend root after pnpm build. No driver or production
// instrumentation required. Each size gets a fresh browser profile.
import { build, preview } from "vite";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync, brotliCompressSync } from "node:zlib";

const assets = process.argv[2] ?? "dist/assets";
const metadata = await readFile(join(assets, "..", "renderer.json"), "utf8");
const { renderer, scripts } = JSON.parse(metadata);

const files = (await readdir(assets))
    .filter((name) => name.endsWith(".js"))
    .sort();

if (
    JSON.stringify(files.map((file) => "assets/" + file)) !==
    JSON.stringify(scripts)
) {
    throw Error(
        "Missing or stale JavaScript. Rebuild into a clean dist directory.",
    );
}

if (process.env.VITE_RENDERER && process.env.VITE_RENDERER !== renderer) {
    throw Error(
        "Renderer mismatch. Rebuild the app for " + process.env.VITE_RENDERER,
    );
}

// Pin the benchmark fixture to the renderer actually present in the measured JS.
process.env.VITE_RENDERER = renderer;

const sizes = { raw: 0, gzip: 0, brotli: 0 };
for (const name of files) {
    const data = await readFile(join(assets, name));
    sizes.raw += data.length;
    sizes.gzip += gzipSync(data).length;
    sizes.brotli += brotliCompressSync(data).length;
}

const temp = await mkdtemp(join(tmpdir(), "place-bench-"));
const outDir = join(temp, "site");
const settings = { logLevel: "error", build: { outDir } };
const results = [];
let server;
try {
    await build({
        ...settings,
        plugins: [
            {
                name: "benchmark",
                transformIndexHtml: {
                    order: "post",
                    handler: (html) =>
                        html.replace(/<link rel="preload"[^>]*>/g, ""),
                },
                configResolved(config) {
                    config.build.rollupOptions.input = resolve(
                        "benchmark/index.html",
                    );
                },
            },
        ],
    });
    let receive;
    server = await preview({
        ...settings,
        preview: { host: "127.0.0.1", port: 4197 },
        plugins: [
            {
                name: "capture",
                configurePreviewServer(server) {
                    server.middlewares.use("/result", async (req, res) => {
                        if (req.method !== "POST")
                            return res.writeHead(405).end();
                        let data = "";
                        for await (const chunk of req) data += chunk;
                        res.end("OK");
                        receive(req.url, data);
                    });
                },
            },
        ],
    });
    for (const [size, dpr] of [
        [1024, 1],
        [2048, 2],
    ]) {
        const query = "?size=" + size + "&id=" + crypto.randomUUID();
        const browser = spawn(
            process.env.CHROMIUM || "chromium",
            [
                "--headless",
                "--no-first-run",
                "--disable-background-networking",
                "--enable-precise-memory-info",
                "--js-flags=--expose-gc",
                "--window-size=960,800",
                "--user-data-dir=" + join(temp, String(size)),
                "--force-device-scale-factor=" + dpr,
                ...(process.env.GPU_FLAGS || "").split(" ").filter(Boolean),
                server.resolvedUrls.local[0] + "benchmark/index.html" + query,
            ],
            { stdio: ["ignore", "ignore", "inherit"] },
        );
        const exited = once(browser, "exit");
        let timer;
        try {
            const result = await Promise.race([
                exited.then(([code]) => {
                    throw Error("Chromium exited " + code);
                }),
                new Promise((resolve, reject) => {
                    timer = setTimeout(
                        () => reject(Error("Benchmark timeout")),
                        120000,
                    );
                    receive = (url, data) => {
                        if (url.endsWith(query)) resolve(JSON.parse(data));
                    };
                }),
            ]);
            if (result.error) throw Error(result.error);
            if (result.renderer !== renderer) {
                throw Error(
                    "The browser and the measured bundle used different renderers",
                );
            }

            results.push(result);
        } finally {
            clearTimeout(timer);
            browser.kill();
            await exited;
        }
    }
    console.log(JSON.stringify({ renderer, sizes, results }, null, 2));
} finally {
    await server?.close();
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
