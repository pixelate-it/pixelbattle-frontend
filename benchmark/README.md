# Place benchmark

1. Install the pinned packages and generate the protocol as for the normal build.
2. Run `pnpm build` from the frontend root.
3. Run `node benchmark/run.mjs > result.json`. Set `CHROMIUM` to a Chromium
   executable and `GPU_FLAGS` to any required space-separated GPU flags.
   Use the same flags and check the reported GPU across runs.

The runner totals all JS assets in dist/assets (including lazy chunks, per-file
gzip and Brotli), then builds a separate production fixture with the same Vite
config. It uses disposable profiles on port 4197 and no game backend.
Each 800×600 CSS viewport gets one second idle, 90 steps per active scenario
(drag and wheel, two distant pixels, a 64×64 batch, drag and wheel with grid,
heatmap and stencil), another second idle and three remounts. The socket bus
receives decoded events. The fixture emulates an unchanged heatmap on poll.

Arrays are p50/p95/p99 in ms. CPU and disjoint-checked WebGL timer queries
cover the renderer call only. Input measures synchronous scenario work.
Interval is browser RAF cadence including the driver, not GPU completion.
Initialization ends after the first render submission and excludes image
decoding. Counts include actual WebGL draws and texture calls. Bytes assume
RGBA8, the format used in these measured scenarios. Heap is Chromium's
usedJSHeapSize in bytes, subject to GC and excluding GPU memory. Timer precision
can round short CPU work to zero. Null denotes unavailable samples.
