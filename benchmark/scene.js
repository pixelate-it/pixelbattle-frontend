import { PlaceApp } from "@place-renderer";
import { AppImage, AppFetch } from "@classes";
import { AppOverlay } from "@classes/AppOverlay";
import { Point } from "@classes/Point";
import {
    useInfoStore,
    usePlaceStore,
    useOverlayStore,
    useHeatmapStore,
    useGridStore,
    useCoordinatesStore,
} from "@stores";
import { bus } from "@utils/events";
import "../src/bootstrap/socket.events";

const frame = () => new Promise(requestAnimationFrame);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function percentiles(values) {
    if (!values.length) return null;
    values.sort((a, b) => a - b);
    return [0.5, 0.95, 0.99].map(
        (p) => +values[Math.ceil(values.length * p) - 1].toFixed(3),
    );
}

function painted(side, color) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, side, side);
    return canvas;
}

function fixture(side, color) {
    return AppImage.fromCanvas(painted(side, color), false);
}

async function heatmap(size) {
    const blob = await new Promise((resolve) => {
        painted(size, "#d3582d").toBlob(resolve);
    });

    const image = new Image();
    image.src = URL.createObjectURL(blob);

    try {
        await image.decode();
        return image;
    } finally {
        URL.revokeObjectURL(image.src);
    }
}

export async function run() {
    const size = Number(new URLSearchParams(location.search).get("size"));
    const image = await fixture(size, "#395063");
    usePlaceStore.setState({ image, isLoading: false });
    useInfoStore.setState({ info: { canvas: { width: size, height: size } } });
    useCoordinatesStore.setState({ fetchInfo: async () => {} });
    const heat = await heatmap(size);
    AppFetch.heatmap = async (etag) =>
        etag ? null : { image: heat, etag: "fixture" };
    const overlay = await fixture(64, "#2579c0");
    const mount = async () => {
        const canvas = document.body.appendChild(
            document.createElement("canvas"),
        );
        const app = await PlaceApp.create({ current: canvas });
        app.load(usePlaceStore.getState());
        return { app, canvas };
    };
    const start = performance.now();
    const { app, canvas } = await mount();
    const gl = canvas.getContext("webgl2");
    if (!gl) throw Error("WebGL 2 unavailable. Check GPU_FLAGS.");
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const result = {
        size,
        renderer: app.renderer ? "planar" : "pixi",
        dpr: devicePixelRatio,
        buffer: [canvas.width, canvas.height],
        browser: navigator.userAgent,
        gpu: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
        timer: !!ext,
    };
    let stats;
    const renderer = app.renderer ?? app.app.renderer;
    const camera = app.renderer?.camera;

    function frameView(x, y, zoom) {
        if (camera) {
            camera.set(x, y, zoom);
            return;
        }

        app.viewport.setZoom(zoom, true);
        app.viewport.moveCenter(x, y);
        app.viewport.emit("zoomed", { viewport: app.viewport, type: "wheel" });
    }

    const render = renderer.render.bind(renderer);
    let sample;
    let first = true;
    renderer.render = (...args) => {
        const q = stats && ext && gl.createQuery();
        if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        const before = performance.now();
        render(...args);
        sample?.();
        if (first) result.initMs = performance.now() - start;
        first = false;
        if (stats) stats.cpu.push(performance.now() - before);
        if (q) {
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            stats.queries.push(q);
        }
    };
    for (const name of [
        "drawElements",
        "drawArrays",
        "drawElementsInstanced",
        "drawArraysInstanced",
        "texImage2D",
        "texSubImage2D",
    ]) {
        const call = gl[name].bind(gl);
        gl[name] = (...a) => {
            if (stats) {
                if (name.startsWith("draw")) stats.draws++;
                else {
                    const i = name === "texImage2D" ? 3 : 4;
                    const src = a.at(-1);
                    const w = a.length >= 9 ? a[i] : src.width;
                    const h = a.length >= 9 ? a[i + 1] : src.height;
                    stats.uploads++;
                    stats.bytes += w * h * 4;
                }
            }
            return call(...a);
        };
    }
    let callbacks = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) =>
        raf((t) => {
            callbacks++;
            fn(t);
        });
    async function measure(name, step) {
        await wait(350);
        callbacks = 0;
        stats = { cpu: [], queries: [], draws: 0, uploads: 0, bytes: 0 };
        const intervals = [],
            input = [];
        const begin = performance.now();
        if (!step) await wait(1000);
        else {
            let prev = await frame();
            for (let i = 0; i < 90; i++) {
                const at = performance.now();
                step(i);
                input.push(performance.now() - at);
                const now = await frame();
                intervals.push(now - prev);
                prev = now;
            }
            await frame();
        }
        const { cpu, queries, ...counts } = stats;
        stats = null;
        const ms = performance.now() - begin;
        const rafCallbacks = callbacks;
        const gpu = [];
        if (queries.length) {
            for (
                let i = 0;
                i < 30 &&
                !gl.getQueryParameter(
                    queries.at(-1),
                    gl.QUERY_RESULT_AVAILABLE,
                );
                i++
            )
                await frame();
            if (!gl.getParameter(ext.GPU_DISJOINT_EXT))
                for (const q of queries) {
                    if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))
                        gpu.push(
                            gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6,
                        );
                }
            queries.forEach((q) => gl.deleteQuery(q));
        }
        result[name] = {
            ms,
            frames: cpu.length,
            rafCallbacks,
            ...counts,
            interval: percentiles(intervals),
            cpu: percentiles(cpu),
            gpu: percentiles(gpu),
            input: percentiles(input),
            heap: performance.memory?.usedJSHeapSize,
        };
    }
    function retainedHeap() {
        if (!window.gc) return null;

        window.gc();

        return performance.memory?.usedJSHeapSize ?? null;
    }

    await measure("idle");
    result.idle.retainedHeap = retainedHeap();
    const wheel = (dy) =>
        canvas.dispatchEvent(
            new WheelEvent("wheel", {
                clientX: 400,
                clientY: 300,
                deltaY: dy,
                bubbles: true,
                cancelable: true,
            }),
        );
    const pointer = (type, x, buttons) =>
        canvas.dispatchEvent(
            new PointerEvent(type, {
                pointerType: "mouse",
                pointerId: 1,
                isPrimary: true,
                buttons,
                clientX: x,
                clientY: 300,
                bubbles: true,
            }),
        );
    const move = (i) => {
        if (!i) pointer("pointerdown", 400, 1);
        pointer("pointermove", 400 + Math.round(70 * Math.sin(i / 15)), 1);
        if (i % 6 === 0) wheel(i < 45 ? -50 : 50);
        if (i === 89) pointer("pointerup", 378, 0);
    };
    await measure("motion", move);
    result.zoom = camera?.zoom ?? app.viewport.scale.x;
    const pixels = Array.from({ length: 4096 }, (_, i) => ({
        x: i % 64,
        y: i >> 6,
        color: i * 397,
    }));
    await measure("sparse", (i) =>
        bus.emit("socket:batch", {
            pixels: [
                { x: i, y: 0, color: i },
                { x: i, y: size - 1, color: i },
            ],
        }),
    );
    await measure("batch", (i) => {
        for (const p of pixels) p.color ^= 0xffffff;
        bus.emit("socket:batch", { pixels });
    });
    frameView(size / 2, size / 2, 8);
    useGridStore.getState().toggle();
    useHeatmapStore.getState().toggle();
    useOverlayStore.setState({
        current: 0,
        overlays: [
            new AppOverlay(
                overlay,
                "fixture",
                new Point(size / 2 - 32, size / 2 - 32),
                overlay.blob,
                50,
            ),
        ],
    });
    // Validate the composited framebuffer before timing. A disabled stencil
    // or a late heatmap must never produce a cheaper "layers" result.
    await wait(250);
    sample = () => {
        const dpr = devicePixelRatio;
        const read = (offset, width = 1) => {
            const rgba = new Uint8Array(width * 4);

            gl.readPixels(
                canvas.width / 2 + offset * dpr,
                canvas.height / 2 + 12 * dpr,
                width,
                1,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                rgba,
            );

            return rgba;
        };

        const stencil = read(12);
        const heat = read(300);
        const row = read(300, 16 * dpr);
        const grid = row.some((value, i) => i % 4 === 0 && value !== heat[0]);

        result.composite = { stencil: [...stencil], heat: [...heat], grid };
    };

    frameView(size / 2 + 0.01, size / 2, 8);
    await frame();
    await frame();
    sample = null;

    const composite = result.composite;
    const matches = (actual, expected) =>
        expected.every((channel, i) => Math.abs(actual[i] - channel) <= 2);

    if (
        !composite?.grid ||
        !matches(composite.heat, [211, 88, 45]) ||
        !matches(composite.stencil, [124, 105, 119])
    ) {
        throw Error("Incomplete layers " + JSON.stringify(composite));
    }

    frameView(size / 2, size / 2, 8);
    await measure("layers", move);
    await measure("layersIdle");
    result.layersIdle.retainedHeap = retainedHeap();
    // Keep correctness checks outside the timed scenarios. Read before
    // presentation, as the default framebuffer is discarded after compositing.
    useGridStore.getState().toggle();
    useHeatmapStore.getState().hide();
    useOverlayStore.setState({ current: -1, overlays: [] });
    const small = await fixture(128, "#182638");
    usePlaceStore.setState({ image: small });
    useInfoStore.setState({
        info: { cooldown: 100, canvas: { width: 128, height: 128 } },
    });
    bus.emit("place:reload", small);
    canvas.style.width = "640px";
    window.dispatchEvent(new Event("resize"));
    frameView(64.5, 64.5, 5.5);
    document.dispatchEvent(
        new PointerEvent("pointermove", { pointerType: "mouse" }),
    );
    const check = async (label, expected) => {
        let color;
        sample = () => {
            const rgba = new Uint8Array(4);
            gl.readPixels(
                canvas.width / 2,
                canvas.height / 2,
                1,
                1,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                rgba,
            );
            color = Array.from(rgba).join();
        };
        await frame();
        await frame();
        sample = null;
        if (color !== expected) throw Error(label + " got " + color);
    };
    await check("resize", "24,38,56,255");
    bus.emit("socket:pixel", { x: 64, y: 64, color: 0xff0022 });
    await check("partial", "255,0,34,255");
    const loss = gl.getExtension("WEBGL_lose_context");
    if (loss) {
        const lost = new Promise((resolve) =>
            canvas.addEventListener("webglcontextlost", resolve, {
                once: true,
            }),
        );
        const restored = new Promise((resolve) =>
            canvas.addEventListener("webglcontextrestored", resolve, {
                once: true,
            }),
        );
        loss.loseContext();
        await lost;
        await wait(50);
        loss.restoreContext();
        await restored;
        await check("restored", "255,0,34,255");
        result.restored = true;
    }
    if (camera) {
        const { checkPlanar, checkObserver } =
            await import("./planar-checks.js");

        await checkPlanar(app, canvas, small, overlay, check);
        result.tools = true;

        if (size === 1024) {
            frameView(64.5, 64.5, 5.5);
            result.observer = await checkObserver(renderer, small, (color) => {
                bus.emit("socket:pixel", { x: 64, y: 64, color });
            });
        }
    }

    app.destroy();
    for (let i = 0; i < 3; i++) {
        const next = await mount();
        await frame();
        await frame();
        next.app.destroy();
    }
    await wait(200);
    callbacks = 0;
    await wait(300);
    result.rafAfterDestroy = callbacks;
    return result;
}
