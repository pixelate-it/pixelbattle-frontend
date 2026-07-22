import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Point } from "pixi.js";
import { AppImage } from "./AppImage";
import { AppColor } from "./AppColor";

// jsdom's canvas has no real 2D backing (getContext returns null without the
// native `canvas` package - see the "getContext" console warning elsewhere
// in this suite), so AppImage can't be constructed against a real context.
// This fakes just enough of CanvasRenderingContext2D - a backing pixel
// buffer plus the handful of methods AppImage actually calls - to exercise
// its real pixel read/write logic without a native canvas dependency.
class FakeContext {
    data: Uint8ClampedArray;
    fillStyle = "";
    textAlign = "";
    textBaseline = "";
    font = "";

    constructor(width: number, height: number) {
        this.data = new Uint8ClampedArray(width * height * 4);
    }

    drawImage() {}

    clearRect() {
        this.data.fill(0);
    }

    getImageData(_x: number, _y: number, w: number, h: number) {
        return { data: this.data, width: w, height: h } as ImageData;
    }

    putImageData(imageData: ImageData) {
        this.data = imageData.data as Uint8ClampedArray;
    }

    fillRect() {}
    fillText() {}
}

function fakeImageSource(width: number, height: number) {
    return { width, height } as unknown as HTMLImageElement;
}

describe("AppImage", () => {
    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
            function (this: HTMLCanvasElement) {
                return new FakeContext(this.width, this.height);
            } as unknown as typeof HTMLCanvasElement.prototype.getContext
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("sizes itself to the source image's dimensions", () => {
        const image = AppImage.fromImage(fakeImageSource(10, 8));

        expect(image.size.x).toBe(10);
        expect(image.size.y).toBe(8);
    });

    it("round-trips a pixel's color and alpha through setPixel/getPixel", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));
        const color = new AppColor([0.2, 0.4, 0.6, 0.5]);

        image.setPixel(new Point(1, 2), color);
        const read = image.getPixel(new Point(1, 2));

        expect(read.toNumber()).toBe(color.toNumber());
        expect(read.alpha).toBeCloseTo(color.alpha, 2);
    });

    it("only touches the target pixel, leaving neighbors untouched", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        image.setPixel(new Point(1, 1), new AppColor("#ff0000"));

        for (const [x, y] of [
            [0, 1],
            [2, 1],
            [1, 0],
            [1, 2]
        ]) {
            const neighbor = image.getPixel(new Point(x, y));
            expect(neighbor.alpha).toBe(0);
        }
    });

    it("fillRect fills an inclusive rectangular region and nothing outside it", () => {
        const image = AppImage.fromImage(fakeImageSource(5, 5));
        const color = new AppColor("#00ff00");

        image.fillRect(new Point(1, 1), new Point(3, 3), color);

        for (let y = 1; y <= 3; y++) {
            for (let x = 1; x <= 3; x++) {
                expect(image.getPixel(new Point(x, y)).toNumber()).toBe(
                    color.toNumber()
                );
            }
        }

        // border just outside the filled region stays untouched
        for (const [x, y] of [
            [0, 0],
            [4, 4],
            [0, 2],
            [2, 0],
            [4, 2],
            [2, 4]
        ]) {
            expect(image.getPixel(new Point(x, y)).alpha).toBe(0);
        }
    });

    it("fillRect doesn't care which corner is 'start' vs 'end'", () => {
        const image = AppImage.fromImage(fakeImageSource(5, 5));
        const color = new AppColor("#0000ff");

        // end is up-and-left of start here
        image.fillRect(new Point(3, 3), new Point(1, 1), color);

        expect(image.getPixel(new Point(2, 2)).toNumber()).toBe(
            color.toNumber()
        );
    });

    it("fillRect clamps to the image bounds instead of writing out of range", () => {
        const image = AppImage.fromImage(fakeImageSource(3, 3));
        const color = new AppColor("#ffffff");

        expect(() =>
            image.fillRect(new Point(-5, -5), new Point(10, 10), color)
        ).not.toThrow();

        expect(image.getPixel(new Point(0, 0)).toNumber()).toBe(
            color.toNumber()
        );
        expect(image.getPixel(new Point(2, 2)).toNumber()).toBe(
            color.toNumber()
        );
    });

    it("update() redraws from scratch and invalidates the cached pixel buffer", () => {
        const image = AppImage.fromImage(fakeImageSource(2, 2));
        image.setPixel(new Point(0, 0), new AppColor("#ff0000"));

        image.update(fakeImageSource(2, 2));

        // the fake context's drawImage is a no-op, so a real redraw here
        // means the pixel setPixel touched is back to blank.
        expect(image.getPixel(new Point(0, 0)).alpha).toBe(0);
    });

    it("update() dispatches an 'update' event on the backing canvas", () => {
        const image = AppImage.fromImage(fakeImageSource(2, 2));
        const handler = vi.fn();
        image.canvas.addEventListener("update", handler);

        image.update(fakeImageSource(2, 2));

        expect(handler).toHaveBeenCalledTimes(1);
    });

    it("setPixel dispatches an 'update' event on the backing canvas", () => {
        const image = AppImage.fromImage(fakeImageSource(2, 2));
        const handler = vi.fn();
        image.canvas.addEventListener("update", handler);

        image.setPixel(new Point(0, 0), new AppColor("#ff0000"));

        expect(handler).toHaveBeenCalledTimes(1);
    });
});
