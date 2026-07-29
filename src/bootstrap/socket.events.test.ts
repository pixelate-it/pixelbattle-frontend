import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Point } from "pixi.js";
import type { AppColor, AppImage } from "@classes";
import type { GameInfo } from "@interfaces";
import { GameStatus } from "@interfaces";
import { useInfoStore, usePlaceStore, useTimeTravelStore } from "@stores";
import { bus } from "@utils/events";

// Registers the handlers under test on the bus (side-effect-only module).
import "./socket.events";

/**
 * Stands in for AppImage: the real one needs a 2D context jsdom doesn't have
 * (see AppImage.test.ts), and what matters here is only *which* writes the
 * handler makes, not how they land in a pixel buffer.
 */
function fakeImage(width: number, height: number) {
    return {
        size: new Point(width, height),
        setPixelPending: vi.fn(),
        flushPending: vi.fn(),
        fillRect: vi.fn(),
    };
}

type FakeImage = ReturnType<typeof fakeImage>;

function install(image: FakeImage, canvas = image.size) {
    usePlaceStore.setState({ image: image as unknown as AppImage });
    useInfoStore.setState({
        info: {
            canvas: { width: canvas.x, height: canvas.y },
            status: GameStatus.Running,
        } as GameInfo,
    });
}

/** The handlers coalesce writes into one flush per animation frame. */
function nextFrame() {
    return new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
    );
}

describe("socket:batch (moderator rollback)", () => {
    beforeEach(() => {
        useTimeTravelStore.setState({ active: false });
    });

    afterEach(() => {
        usePlaceStore.setState({ image: null });
        useInfoStore.setState({ info: null });
        useTimeTravelStore.setState({ active: false });
    });

    it("paints every reverted pixel, decoding ids against the image width", async () => {
        const image = fakeImage(100, 50);
        install(image);

        // id = y * width + x: (5,0), (0,1) and (99,49) - including both edges,
        // since an off-by-one in the decode only shows up there.
        bus.emit("socket:batch", {
            pixels: [
                { id: 5, color: 0xff0000 },
                { id: 100, color: 0x00ff00 },
                { id: 4999, color: 0x0000ff },
            ],
        });

        expect(image.setPixelPending).toHaveBeenCalledTimes(3);

        const calls = image.setPixelPending.mock.calls as unknown as [
            Point,
            AppColor,
        ][];

        const points = calls.map(([point]) => [point.x, point.y]);
        expect(points).toEqual([
            [5, 0],
            [0, 1],
            [99, 49],
        ]);

        const colors = calls.map(([, color]) => color.toNumber());
        expect(colors).toEqual([0xff0000, 0x00ff00, 0x0000ff]);
    });

    it("repaints once for the whole batch rather than once per pixel", async () => {
        const image = fakeImage(100, 50);
        install(image);

        bus.emit("socket:batch", {
            pixels: Array.from({ length: 500 }, (_, index) => ({
                id: index,
                color: 0x000000,
            })),
        });

        expect(image.flushPending).not.toHaveBeenCalled();

        await nextFrame();

        expect(image.setPixelPending).toHaveBeenCalledTimes(500);
        expect(image.flushPending).toHaveBeenCalledTimes(1);
    });

    it("drops the batch while the canvas is showing a past moment", async () => {
        const image = fakeImage(100, 50);
        install(image);
        useTimeTravelStore.setState({ active: true });

        bus.emit("socket:batch", { pixels: [{ id: 5, color: 0xff0000 }] });

        await nextFrame();

        // Painting into the history frame on screen would mix the present into
        // the past; leaving time travel refetches the live snapshot instead.
        expect(image.setPixelPending).not.toHaveBeenCalled();
        expect(image.flushPending).not.toHaveBeenCalled();
    });

    it("drops the batch when the image has not caught up to a resized canvas", async () => {
        const image = fakeImage(100, 50);
        // The server already announced 200 wide; the new snapshot is in flight.
        install(image, new Point(200, 50));

        bus.emit("socket:batch", { pixels: [{ id: 5, color: 0xff0000 }] });

        await nextFrame();

        // Ids numbered against 200 would scatter if decoded against 100.
        expect(image.setPixelPending).not.toHaveBeenCalled();
    });

    it("is a no-op with no image loaded yet", () => {
        usePlaceStore.setState({ image: null });

        expect(() =>
            bus.emit("socket:batch", { pixels: [{ id: 5, color: 0xff0000 }] }),
        ).not.toThrow();
    });
});
