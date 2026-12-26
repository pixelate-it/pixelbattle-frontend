# Place benchmark

## Run locally

Initialize the submodules, install dependencies and run `pnpm proto:generate`.
Run these commands from the frontend root with Chromium installed.

```sh
pnpm build
node benchmark/run.mjs > /tmp/planar.json
```

The recorded Linux runs used the following environment variable.

```sh
export GPU_FLAGS="--use-gl=angle --use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist"
```

Check the GPU string in the JSON before comparing runs. The runner checks
the production JS list against `dist/renderer.json`. Before timing layers it
verifies the grid, decoded heatmap and translucent stencil by reading pixels
back from WebGL. Separate checks cover rollback, long-press dragging and
cancellation, touch zoom, camera lock, alignment at 5.5× and PNG export.

To reproduce the two historical baselines, use a separate checkout of
[`c38a63c`](https://github.com/pixelate-it/pixelbattle-frontend/tree/c38a63c15ab822076cb4bef273adc40568d8a27f/benchmark)
with its own lockfile and dependencies. Follow that revision's instructions
to run `bash benchmark/compare-pixi.sh /tmp/place-comparison`. This keeps the
old dependencies out of the current application.

## Interactive preview

Run `node benchmark/demo.mjs` to sample the project's own pixel art, or
`node benchmark/demo.mjs /path/to/board.png` for a local opaque board.
Open <http://127.0.0.1:4198/benchmark/demo.html>. Drag to pan, zoom with
wheel or pinch, toggle the grid at 4× or closer, hold a stencil to edit it,
and drag out a selection. The demo uses the Planar frontend adapter without
a backend. It serves the optional fixture on loopback until the process exits.
Append `?verify` to compare every framebuffer pixel with the decoded image at
1:1 in the browser console. Use an image that fits the WebGL drawing buffer.
Stop the server with Ctrl+C.

## What is measured

Each browser uses a disposable profile, a loopback server and an 800×600 CSS
viewport. The two configurations are 1024² at DPR 1 and 2048² at DPR 2.
The second changes both surface size and DPR. Compare engines within a
configuration. These runs do not isolate the effect of DPR alone.

- Idle windows last one second. Active scenarios each drive 90 animation steps
  of drag and wheel, two distant edits, a contiguous 64×64 batch and movement
  with grid, opaque heatmap and a half-opacity stencil. The driver dispatches
  decoded socket events. The heatmap uses a decoded PNG, then returns unchanged
  on poll. Each browser exercises three remounts.
- Arrays give p50, p95 and p99 in milliseconds. Each initialization is a single
  sample from mount to first render submission, excluding image decode.
  Input covers synchronous event dispatch. RAF interval measures browser
  cadence. Static frames can be skipped during a gesture.
- CPU timings and disjoint-checked WebGL timer queries cover the renderer call.
  Planar composes layers inside that call. Pixi can update the viewport and
  submit texture changes before it. The numbers omit work outside that
  boundary. Timer precision can round short CPU work to zero. Null denotes
  unavailable samples.
- Draw counts and RGBA8 upload byte totals come from WebGL calls. Browser
  usedJSHeapSize is sampled at the end of each scenario. The two idle windows
  also report retainedHeap after an explicit collection outside the timed
  section. Neither metric covers all browser-native memory or GPU storage.
- Size totals include every production JS asset, including lazy chunks,
  compressed separately with Node gzip and Brotli. They exclude the test
  fixture, CSS and other non-JS files. Initial page transfer depends on which
  chunks are loaded.

## Recorded runs

The [original](results/pixi-original.json) uses frontend `4d7eb8d` (application
code from `01218f4`). The [optimized Pixi](results/pixi-optimized.json) uses
`593ae4c`. [Planar](results/planar.json) uses frontend `329ba20` and engine
`f5b5cbc`. The timed scenarios use the same inputs and layer checks. Results
are from one run per configuration on NixOS, headless Chromium 159, Radeon
RX 570 via ANGLE Vulkan and RADV. This is hardware WebGL. It does not cover
physical mobile devices, WebKit, live traffic or server latency.

| Production JS bytes | Original Pixi | Optimized Pixi | Planar |
| ------------------- | ------------: | -------------: | -----: |
| raw                 |       1082444 |        1086738 | 458634 |
| gzip                |        326176 |         327861 | 149536 |
| brotli              |        281981 |         283274 | 129033 |

| 1024², DPR 1                    |         Original Pixi |        Optimized Pixi |                Planar |
| ------------------------------- | --------------------: | --------------------: | --------------------: |
| Initialization ms               |                  74.4 |                    68 |                  24.2 |
| idle frames / second            |                    60 |                     0 |                     0 |
| idle retained JS heap MiB       |                  8.33 |                  8.17 |                  6.12 |
| layersIdle frames / second      |                    60 |                     0 |                     0 |
| layersIdle retained JS heap MiB |                 10.65 |                  9.49 |                  6.54 |
| sparse uploads / bytes          |        90 / 377487360 |             180 / 720 |             180 / 720 |
| batch uploads / bytes           |        90 / 377487360 |        180 / 23247360 |          90 / 1474560 |
| Batch input ms                  |       [0.9, 1.5, 3.8] |       [0.1, 0.2, 1.8] |       [0.1, 0.2, 1.8] |
| motion draws / frames           |              184 / 92 |              180 / 90 |              270 / 90 |
| motion cpu ms                   |       [0.1, 0.2, 0.6] |       [0.1, 0.3, 0.9] |       [0.1, 0.2, 1.2] |
| motion gpu ms                   |  [0.049, 0.05, 0.098] |  [0.049, 0.05, 0.575] | [0.041, 0.043, 0.967] |
| motion interval ms              |    [16.7, 16.7, 16.8] |    [16.7, 16.8, 16.8] |    [16.7, 16.8, 16.8] |
| layers draws / frames           |              368 / 92 |              360 / 90 |              440 / 88 |
| layers cpu ms                   |       [0.1, 0.2, 0.7] |       [0.1, 0.2, 0.3] |       [0.1, 0.2, 0.2] |
| layers gpu ms                   | [0.126, 0.129, 0.291] | [0.121, 0.125, 0.244] | [0.062, 0.092, 0.094] |
| layers interval ms              |    [16.7, 16.7, 16.8] |    [16.7, 16.7, 16.8] |    [16.7, 16.8, 16.8] |

| 2048², DPR 2                    |         Original Pixi |        Optimized Pixi |                Planar |
| ------------------------------- | --------------------: | --------------------: | --------------------: |
| Initialization ms               |                  79.6 |                  80.4 |                  36.1 |
| idle frames / second            |                    60 |                     0 |                     0 |
| idle retained JS heap MiB       |                 20.33 |                 20.14 |                 18.12 |
| layersIdle frames / second      |                    60 |                     0 |                     0 |
| layersIdle retained JS heap MiB |                 23.78 |                 21.49 |                 18.54 |
| sparse uploads / bytes          |       90 / 1509949440 |             180 / 720 |             180 / 720 |
| batch uploads / bytes           |       90 / 1509949440 |        180 / 46471680 |          90 / 1474560 |
| Batch input ms                  |       [1.1, 1.7, 3.9] |       [0.2, 0.3, 1.4] |       [0.1, 0.2, 1.2] |
| motion draws / frames           |              184 / 92 |              180 / 90 |              270 / 90 |
| motion cpu ms                   |       [0.1, 0.3, 0.7] |       [0.1, 0.3, 0.8] |       [0.1, 0.2, 1.2] |
| motion gpu ms                   | [0.068, 0.127, 0.128] | [0.079, 0.127, 0.644] | [0.116, 0.118, 0.857] |
| motion interval ms              |    [16.7, 16.7, 16.8] |    [16.7, 16.7, 16.8] |    [16.7, 16.8, 16.8] |
| layers draws / frames           |              368 / 92 |              360 / 90 |              440 / 88 |
| layers cpu ms                   |       [0.1, 0.2, 0.7] |       [0.1, 0.3, 0.3] |         [0, 0.2, 0.2] |
| layers gpu ms                   | [0.271, 0.384, 0.385] | [0.257, 0.368, 0.374] | [0.305, 0.328, 0.329] |
| layers interval ms              |    [16.7, 16.8, 16.8] |    [16.7, 16.7, 16.8] |    [16.7, 16.8, 16.8] |

## Reading the results

The Planar build used 54.4% less gzipped JS than the optimized baseline.
Both drew zero frames on a static board and uploaded 720 bytes for 180 sparse
edits. On the larger board the baseline transferred 31.5 times as many bytes
for 90 dense patches.

Planar issued an extra draw per rendered frame. Its motion CPU and GPU p99
were higher in both configurations. At DPR 2, the layered GPU median rose
from 0.257 to 0.305 ms. The frame interval p99 stayed at 16.8 ms in these
60 Hz runs. The measurements do not establish maximum FPS.

## Watching a live board

The Planar run adds a separate check on the 1024² board after the comparative
timings. Chromium waits 15.1 seconds without input, then receives one edit
every 8 ms. Each two-second window delivered 250 edits. The renderer drew
20 frames while focused (10 fps) and 9 after blur (4.5 fps). The CPU image
held the latest edit in both windows. Focus promoted the next pending paint
to the next animation frame.

Headless Chromium received synthetic blur and focus events. Hidden-tab
scheduling and wake-up on input are covered by unit tests. These results do
not measure power consumption or browser throttling on a second monitor.
