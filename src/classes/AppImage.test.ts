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
    width: number;
    height: number;
    fillStyle = "";
    textAlign = "";
    textBaseline = "";
    font = "";

    drawImage() {}

    clearRect() {
        this.data.fill(0);
    }

    constructor(width: number, height: number) {
        this.data = new Uint8ClampedArray(width * height * 4);
        this.width = width;
        this.height = height;
    }

    // A copy, as a real canvas hands out: the buffer AppImage writes into is
    // its own until it is published, which is the whole point of the region
    // bookkeeping below.
    getImageData(_x: number, _y: number, w: number, h: number) {
        return {
            data: new Uint8ClampedArray(this.data),
            width: w,
            height: h
        } as ImageData;
    }

    // Honours the dirty rectangle, so a test can tell a write that was
    // published from one that was only made.
    putImageData(
        imageData: ImageData,
        dx: number,
        dy: number,
        dirtyX = 0,
        dirtyY = 0,
        dirtyWidth = this.width,
        dirtyHeight = this.height
    ) {
        const source = imageData.data;

        for (let y = dirtyY; y < dirtyY + dirtyHeight; y++) {
            for (let x = dirtyX; x < dirtyX + dirtyWidth; x++) {
                const from = (x + y * this.width) * 4;
                const to = (x + dx + (y + dy) * this.width) * 4;

                for (let i = 0; i < 4; i++)
                    this.data[to + i] = source[from + i];
            }
        }
    }

    fillRect() {}
    fillText() {}
}

function fakeImageSource(width: number, height: number) {
    return { width, height } as unknown as HTMLImageElement;
}

/** The context AppImage is actually drawing into, for reading back. */
const contexts = new WeakMap<HTMLCanvasElement, FakeContext>();

function published(image: AppImage, x: number, y: number) {
    const context = contexts.get(image.canvas)!;
    const index = (x + y * image.size.x) * 4;

    return Array.from(context.data.slice(index, index + 4));
}

describe("AppImage", () => {
    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
            function (this: HTMLCanvasElement) {
                const context = new FakeContext(this.width, this.height);
                contexts.set(this, context);

                return context;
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

    it("setPixel publishes the pixel it wrote", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        image.setPixel(new Point(2, 3), new AppColor("#ff0000"));

        // Only the region actually written is copied to the canvas, so a
        // region that missed the write is a pixel nobody ever sees.
        expect(published(image, 2, 3)).toEqual([255, 0, 0, 255]);
    });

    it("publishes every pending pixel on the next flush, however far apart", () => {
        const image = AppImage.fromImage(fakeImageSource(8, 8));

        image.setPixelPending(new Point(0, 0), new AppColor("#ff0000"));
        image.setPixelPending(new Point(7, 6), new AppColor("#00ff00"));
        image.flushPending();

        expect(published(image, 0, 0)).toEqual([255, 0, 0, 255]);
        expect(published(image, 7, 6)).toEqual([0, 255, 0, 255]);
        // The region spanning the two is republished as it stands, which for
        // anything between them is the blank it already was.
        expect(published(image, 4, 4)).toEqual([0, 0, 0, 0]);
    });

    it("a setPixel carries out whatever was left pending with it", () => {
        const image = AppImage.fromImage(fakeImageSource(8, 8));

        image.setPixelPending(new Point(6, 6), new AppColor("#00ff00"));
        image.setPixel(new Point(1, 1), new AppColor("#ff0000"));

        expect(published(image, 1, 1)).toEqual([255, 0, 0, 255]);
        expect(published(image, 6, 6)).toEqual([0, 255, 0, 255]);
    });

    it("fillRect publishes the whole region it filled", () => {
        const image = AppImage.fromImage(fakeImageSource(5, 5));

        const color = new AppColor("#00ff00");

        image.fillRect(new Point(1, 1), new Point(3, 3), color);

        expect(published(image, 1, 1)).toEqual([0, 255, 0, 255]);
        expect(published(image, 3, 3)).toEqual([0, 255, 0, 255]);
        expect(published(image, 4, 4)).toEqual([0, 0, 0, 0]);
    });

    it("setPixel dispatches an 'update' event on the backing canvas", () => {
        const image = AppImage.fromImage(fakeImageSource(2, 2));
        const handler = vi.fn();
        image.canvas.addEventListener("update", handler);

        image.setPixel(new Point(0, 0), new AppColor("#ff0000"));

        expect(handler).toHaveBeenCalledTimes(1);
    });

    /* Math.min and Math.max carry NaN straight through the clamps on the
     * pending region, so one bad coordinate poisoned the dirty rectangle and
     * every commit after it threw out of putImageData ("Argument 4 is not a
     * finite value") - the canvas stopped repainting at all until the image
     * was replaced. */
    it.each([
        ["NaN", NaN],
        ["Infinity", Infinity]
    ])("drops a write at a %s coordinate", (_name, value) => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        image.setPixel(new Point(value, 1), new AppColor("#ff0000"));
        // The write after it still publishes, which is what a poisoned region
        // used to prevent for the rest of the image's life.
        image.setPixel(new Point(2, 2), new AppColor("#00ff00"));

        expect(published(image, 2, 2)).toEqual([0, 255, 0, 255]);
    });

    it("drops a fill with a non-finite corner", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        image.fillRect(
            new Point(0, 0),
            new Point(NaN, 2),
            new AppColor("#ff0000")
        );
        image.setPixel(new Point(1, 1), new AppColor("#00ff00"));

        expect(published(image, 1, 1)).toEqual([0, 255, 0, 255]);
    });
});
