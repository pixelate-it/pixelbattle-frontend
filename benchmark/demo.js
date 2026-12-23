import { PlaceApp } from "../src/components/Place/planar/PlaceApp";
import { AppImage } from "@classes";
import { Point } from "@classes/Point";
import { AppOverlay } from "@classes/AppOverlay";
import {
    useInfoStore,
    usePlaceStore,
    useOverlayStore,
    useCoordinatesStore,
    useGridStore,
    useSnapshotStore,
} from "@stores";

// Sample the frontend's own banner at the pixel pitch of each drawing.
async function artwork() {
    const banner = new Image();
    banner.src = "/images/meta/banner.png";
    await banner.decode();

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = 120;
    canvas.height = 72;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.drawImage(banner, 648, 378, 550, 251, 2, 34, 77, 35);
    ctx.drawImage(banner, 1040, 108, 159, 266, 87, 12, 27, 45);
    ctx.drawImage(banner, 508, 472, 136, 156, 4, 6, 19, 22);
    ctx.drawImage(banner, 968, 90, 68, 119, 30, 7, 12, 21);
    ctx.drawImage(banner, 924, 215, 110, 158, 50, 3, 18, 26);
    ctx.drawImage(banner, 848, 285, 70, 88, 70, 9, 14, 18);

    const image = await AppImage.fromCanvas(canvas, false);
    canvas.width = canvas.height = 16;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(banner, 431, 553, 72, 74, 0, 0, 16, 16);

    const gem = await AppImage.fromCanvas(canvas, false);
    return { image, gem };
}

const canvas = document.querySelector("canvas");
const { image: fallback, gem } = await artwork();
const fixture = import.meta.env.VITE_DEMO_FIXTURE;
const image = fixture ? await AppImage.fromURL(fixture, false) : fallback;
const { x: width, y: height } = image.size;

usePlaceStore.setState({ image, isLoading: false });
useInfoStore.setState({ info: { canvas: { width, height } } });
useCoordinatesStore.setState({ fetchInfo: async () => {} });

// Do not write fixture overlays to the browser's persisted stencil list.
useOverlayStore.persist.setOptions({
    storage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
    },
});

await useOverlayStore.persist.rehydrate();
useOverlayStore.setState({ overlays: [], current: -1 });

const app = await PlaceApp.create({ current: canvas });
app.load(usePlaceStore.getState());

const reset = () => {
    const camera = app.renderer.camera;
    const zoom = Math.min(
        camera.width / (width + 10),
        (camera.height - 90) / height,
    );

    camera.set(width / 2, height / 2 - 30 / zoom, zoom);
};

// Exact RGBA comparison at 1:1, independent of browser and screen DPR.
function verifyPixels() {
    const { renderer } = app;
    const gl = canvas.getContext("webgl2");
    const buffer = new Uint8Array(image.bytes.length);

    renderer.resize(width, height, 1);
    renderer.camera.set(width / 2, height / 2, 1);
    renderer.render();
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, buffer);

    let differences = 0;

    for (let y = 0; y < height; y++) {
        const first = (height - 1 - y) * width * 4;

        for (let x = 0; x < width; x++) {
            const source = (y * width + x) * 4;
            const target = first + x * 4;

            for (let c = 0; c < 4; c++) {
                if (buffer[target + c] !== image.bytes[source + c]) {
                    differences++;
                    break;
                }
            }
        }
    }

    renderer.resize(canvas.clientWidth, canvas.clientHeight);

    console.log("RGBA mismatches", differences, "of", width * height);

    if (differences) throw Error("Unexpected RGBA values");
}

if (new URLSearchParams(location.search).has("verify")) verifyPixels();

reset();

function toggle(id, action) {
    const button = document.getElementById(id);

    button.onclick = () => {
        const enabled = button.getAttribute("aria-pressed") !== "true";
        action(enabled);
        button.setAttribute("aria-pressed", String(enabled));
    };
}

toggle("grid", (visible) => useGridStore.setState({ visible }));
toggle("capture", (enabled) => {
    useSnapshotStore.getState().setStep(enabled ? "first_capture" : "disabled");
});

toggle("overlay", (enabled) => {
    useOverlayStore.setState({
        overlays: enabled
            ? [
                  new AppOverlay(
                      gem,
                      "gem",
                      new Point(Math.floor(width / 2), Math.floor(height / 2)),
                      gem.blob,
                      85,
                  ),
              ]
            : [],
        current: enabled ? 0 : -1,
        draggingMode: false,
    });
});

document.getElementById("reset").onclick = reset;
window.addEventListener("pagehide", () => app.destroy(), { once: true });
