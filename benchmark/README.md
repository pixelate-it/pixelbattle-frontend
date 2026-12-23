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

## Pixi comparison

Run the original at `4d7eb8d` (benchmark only, application from `01218f4`).
The optimized benchmark adds untimed pixel readbacks after the last measured
scenario for resize, a one-pixel update at fractional zoom, and context recovery
when WEBGL_lose_context is supported. It then remounts on the resized scene.

Recorded on NixOS with Chromium 159, Radeon RX 570 via RADV, using
`GPU_FLAGS="--use-gl=angle --use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist"`.
Each file represents one run on one desktop. Mobile hardware and live network
traffic were outside this test. Compare distributions and counts, especially
for short GPU times sensitive to power state. Full JS size includes the
unchanged Pixi fallback renderers, which are loaded on demand.

| Scenario | Original | Optimized |
|---|---:|---:|
| Idle frames per second, both DPRs, with and without layers | 60 | 0 |
| Sparse upload bytes, 1024² / 2048² | 377487360 / 1509949440 | 720 / 720 |
| Batch upload bytes, 1024² / 2048² | 377487360 / 1509949440 | 23247360 / 46471680 |
| Batch input p50 ms, 1024² / 2048² | 1.0 / 1.1 | 0.2 / 0.1 |
| Total JS gzip bytes | 326187 | 327856 |

The revised uploader traded 90 large calls for 180 smaller ones per scenario.
For the 64×64 batch this reduced 25 calls per step in an intermediate version
to two by covering the rows between the first and last texels. Motion and
layers both retained a 16.8 ms p99 RAF interval. Active GPU time did not
consistently improve. The layered DPR 2 median increased from 0.268 to
0.365 ms. See the JSON files for initialization, heap and timing details.
