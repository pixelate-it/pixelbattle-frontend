# Place benchmark

## Run the comparison

Use a full Git checkout with the submodules initialized, dependencies installed
and protocol generated. Start each command in the frontend root. Keep the same
browser, driver, GPU flags, Vite environment, display mode and machine load.

```sh
export GPU_FLAGS="--use-gl=angle --use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist"
bash benchmark/compare-pixi.sh /tmp/place-comparison
VITE_RENDERER=planar pnpm build
VITE_RENDERER=planar node benchmark/run.mjs > /tmp/place-comparison/planar.json
```

The flags above reproduce the recorded Linux setup. Adjust them for your GPU.
Inspect the GPU string in each JSON before comparing runs. Software rasterizers
such as SwiftShader exercise a different performance profile.

The script extracts the original and optimized Pixi trees in temporary
directories, reads their Git submodule pins and uses the same Vite configuration
and measurement code as the Planar run. It reuses the installed modules and
generated protocol. For the original it skips the untimed resize and recovery
checks after measurement. The script never switches the working branch.
To test the Pixi variant of this branch, replace planar with pixi in both
commands and save to a separate file.

The runner checks the actual output chunk list against dist/renderer.json.
It propagates the recorded renderer to the benchmark build even when the
variable is omitted. A conflicting environment, mixed bundle, stale assets
or mismatched browser renderer fails the run. Before timing layers the fixture
checks for grid lines and reads back the heatmap and the translucent stencil.
Planar also exercises rollback, stencil drop and cancellation, touch zoom and
lock, a 5.5× alignment check and snapshot PNG export outside the timing window.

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
`593ae4c`. [Planar](results/planar.json) uses frontend `db63c19` and engine
`f5b5cbc`. The timing harness and distribution metadata are shared. Results
are from one run per configuration on NixOS, headless Chromium 159, Radeon
RX 570 via ANGLE Vulkan and RADV. This is hardware WebGL. It does not cover
physical mobile devices, WebKit, live traffic or server latency.

| Production JS bytes | Original Pixi | Optimized Pixi | Planar |
| ------------------- | ------------: | -------------: | -----: |
| raw                 |       1082444 |        1086738 | 460336 |
| gzip                |        326176 |         327861 | 150297 |
| brotli              |        281981 |         283274 | 129645 |

| 1024², DPR 1                    |         Original Pixi |        Optimized Pixi |                Planar |
| ------------------------------- | --------------------: | --------------------: | --------------------: |
| Initialization ms               |                  74.4 |                    68 |                  22.9 |
| idle frames / second            |                    60 |                     0 |                     0 |
| idle retained JS heap MiB       |                  8.33 |                  8.17 |                  6.13 |
| layersIdle frames / second      |                    60 |                     0 |                     0 |
| layersIdle retained JS heap MiB |                 10.65 |                  9.49 |                  6.56 |
| sparse uploads / bytes          |        90 / 377487360 |             180 / 720 |             180 / 720 |
| batch uploads / bytes           |        90 / 377487360 |        180 / 23247360 |          90 / 1474560 |
| Batch input ms                  |       [0.9, 1.5, 3.8] |       [0.1, 0.2, 1.8] |         [0.1, 0.2, 2] |
| motion draws / frames           |              184 / 92 |              180 / 90 |              270 / 90 |
| motion cpu ms                   |       [0.1, 0.2, 0.6] |       [0.1, 0.3, 0.9] |       [0.1, 0.2, 1.3] |
| motion gpu ms                   |  [0.049, 0.05, 0.098] |  [0.049, 0.05, 0.575] | [0.041, 0.082, 1.017] |
| motion interval ms              |    [16.7, 16.7, 16.8] |    [16.7, 16.8, 16.8] |    [16.7, 16.7, 16.8] |
| layers draws / frames           |              368 / 92 |              360 / 90 |              440 / 88 |
| layers cpu ms                   |       [0.1, 0.2, 0.7] |       [0.1, 0.2, 0.3] |       [0.1, 0.2, 0.2] |
| layers gpu ms                   | [0.126, 0.129, 0.291] | [0.121, 0.125, 0.244] | [0.091, 0.097, 0.184] |
| layers interval ms              |    [16.7, 16.7, 16.8] |    [16.7, 16.7, 16.8] |    [16.7, 16.7, 16.8] |

| 2048², DPR 2                    |         Original Pixi |        Optimized Pixi |                Planar |
| ------------------------------- | --------------------: | --------------------: | --------------------: |
| Initialization ms               |                  79.6 |                  80.4 |                  36.6 |
| idle frames / second            |                    60 |                     0 |                     0 |
| idle retained JS heap MiB       |                 20.33 |                 20.14 |                 18.12 |
| layersIdle frames / second      |                    60 |                     0 |                     0 |
| layersIdle retained JS heap MiB |                 23.78 |                 21.49 |                 18.55 |
| sparse uploads / bytes          |       90 / 1509949440 |             180 / 720 |             180 / 720 |
| batch uploads / bytes           |       90 / 1509949440 |        180 / 46471680 |          90 / 1474560 |
| Batch input ms                  |       [1.1, 1.7, 3.9] |       [0.2, 0.3, 1.4] |       [0.1, 0.2, 1.3] |
| motion draws / frames           |              184 / 92 |              180 / 90 |              270 / 90 |
| motion cpu ms                   |       [0.1, 0.3, 0.7] |       [0.1, 0.3, 0.8] |       [0.1, 0.2, 1.1] |
| motion gpu ms                   | [0.068, 0.127, 0.128] | [0.079, 0.127, 0.644] | [0.074, 0.118, 1.024] |
| motion interval ms              |    [16.7, 16.7, 16.8] |    [16.7, 16.7, 16.8] |    [16.7, 16.7, 16.8] |
| layers draws / frames           |              368 / 92 |              360 / 90 |              440 / 88 |
| layers cpu ms                   |       [0.1, 0.2, 0.7] |       [0.1, 0.3, 0.3] |       [0.1, 0.1, 0.2] |
| layers gpu ms                   | [0.271, 0.384, 0.385] | [0.257, 0.368, 0.374] | [0.292, 0.323, 0.328] |
| layers interval ms              |    [16.7, 16.8, 16.8] |    [16.7, 16.7, 16.8] |    [16.7, 16.7, 16.8] |

## Reading the results

Both demand-driven renderers reached zero idle frames and zero RAF callbacks
after teardown. Both transferred 720 bytes for 180 sparse edits. Planar
uploaded each dense 64×64 patch in a single call. Optimized Pixi transferred
31.5 times as many bytes on the larger board. Planar's production JS total
was 54.2% smaller in gzip than optimized Pixi's.

Planar issued one additional draw per rendered frame in the motion and layer
tests. Its cursor uses two shape passes. Motion CPU and GPU p99 were higher.
At DPR 2, the layered GPU median increased from 0.257 to 0.292 ms compared
with optimized Pixi, while p99 decreased from 0.374 to 0.328 ms. The 60 Hz
RAF interval p99 stayed at 16.8 ms throughout. This experiment does not
establish maximum FPS. Planar submitted 88 layer frames over 90 scripted
steps. The driver also counts callbacks that produce no new rendering.

The first-stage measurements remain available on the pinned next revision.
This comparison reruns those source revisions with the common layer checks,
a decoded heatmap PNG and explicit idle heap sampling. Results can move
between runs with GPU power state, compilation and garbage collection.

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
