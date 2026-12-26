import { build, preview } from "vite";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, copyFile, rm } from "node:fs/promises";

const outDir = await mkdtemp(join(tmpdir(), "planar-demo-"));

const fixture = process.argv[2];

const settings = {
    define: {
        "import.meta.env.VITE_DEMO_FIXTURE": JSON.stringify(
            fixture ? "/fixture.png" : "",
        ),
    },
    build: { outDir },
    plugins: [
        {
            name: "standalone-demo",
            configResolved(config) {
                config.build.rollupOptions.input = resolve(
                    "benchmark/demo.html",
                );
            },
        },
    ],
};

await build(settings);
if (fixture) await copyFile(fixture, join(outDir, "fixture.png"));

const server = await preview({
    ...settings,
    preview: { host: "127.0.0.1", port: 4198 },
});

async function close() {
    await server.close();
    await rm(outDir, { recursive: true, force: true });
}

process.once("SIGINT", close);
process.once("SIGTERM", close);

console.log(server.resolvedUrls.local[0] + "benchmark/demo.html");
