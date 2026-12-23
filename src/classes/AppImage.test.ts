import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Point } from "pixi.js";
import { AppImage } from "./AppImage";
import { AppColor } from "./AppColor";

// jsdom's canvas has no real 2D backing (getContext returns null without the
// native `canvas` package - see the "getContext" console warning elsewhere
// in this suite), so AppImage can't read an image's pixels out against a real
// context. This fakes just enough of CanvasRenderingContext2D - a backing
// pixel buffer plus the handful of methods AppImage actually calls - to
// exercise its real pixel read/write logic without a native canvas dependency.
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

    // A copy, as a real canvas hands out - AppImage takes ownership of what
    // comes back from here and writes into it for the rest of its life.
    getImageData(_x: number, _y: number, w: number, h: number) {
        return {
            data: new Uint8ClampedArray(this.data),
            width: w,
            height: h,
        } as ImageData;
    }

    createImageData(w: number, h: number) {
        return {
            data: new Uint8ClampedArray(w * h * 4),
            width: w,
            height: h,
        } as ImageData;
    }

    putImageData(imageData: ImageData, dx: number, dy: number) {
        const source = imageData.data;

        for (let y = 0; y < imageData.height; y++) {
            for (let x = 0; x < imageData.width; x++) {
                const from = (x + y * imageData.width) * 4;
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

/** Every context handed out, so a materialised canvas can be read back. */
const contexts = new WeakMap<HTMLCanvasElement, FakeContext>();

/** The pixel as it stands in the buffer the GPU uploads from. */
function pixel(image: AppImage, x: number, y: number) {
    const index = (x + y * image.size.x) * 4;

    return Array.from(image.buffer.slice(index, index + 4));
}

/** The pixel as it stands on the lazily materialised export canvas. */
function drawn(image: AppImage, x: number, y: number) {
    const context = contexts.get(image.canvas)!;
    const index = (x + y * image.size.x) * 4;

    return Array.from(context.data.slice(index, index + 4));
}

/** Counts "update" announcements from the moment it is called. */
function watch(image: AppImage) {
    const handler = vi.fn();
    image.addEventListener("update", handler);

    return handler;
}

describe("AppImage", () => {
    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
            function (this: HTMLCanvasElement) {
                const context = new FakeContext(this.width, this.height);
                contexts.set(this, context);

                return context;
            } as unknown as typeof HTMLCanvasElement.prototype.getContext,
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("coalesces horizontal writes without filling gaps or losing the last run", () => {
        const image = AppImage.fromImage(fakeImageSource(64, 64));
        const region = vi.fn();
        const stop = image.trackRegions(region);

        for (let x = 1; x < 42; x++) image.setRgbPending(x, 6, 0xff00ff);
        image.setRgbPending(63, 6, 0xabcdef);
        image.setRgbPending(0, 7, 0xffffff);
        image.flushPending();

        expect(region.mock.calls).toEqual([
            [1, 6, 41, 1],
            [63, 6, 1, 1],
            [0, 7, 1, 1],
        ]);

        image.setPixel(new Point(3, 5), new AppColor(0x224466));
        expect(region).toHaveBeenLastCalledWith(3, 5, 1, 1);

        image.setRgbPending(9, 0, 0);
        image.update(fakeImageSource(64, 64));
        expect(region).toHaveBeenLastCalledWith(0, 0, 64, 64);

        stop();
        image.fillRect(new Point(0, 0), new Point(9, 2), new AppColor(0));
        expect(region).toHaveBeenCalledTimes(5);
    });

    it("uploads clipped rows, optimistic writes and journal replay in texels", () => {
        const image = AppImage.fromImage(fakeImageSource(1024, 32));
        const update = vi.fn();
        image.addEventListener("update", (e) =>
            (e as CustomEvent).detail.upload({ update }),
        );
        const color = new AppColor(0x123456);
        image.setRgbPending(0, 0, 0xff0000);
        image.setPixel(new Point(1023, 31), color);
        image.setPixel(new Point(1023, 31), new AppColor("black"));
        image.fillRect(new Point(-1, 1), new Point(7, 2), color);
        image.beginJournal();
        image.setRgbPending(3, 3, 0x123456);
        image.update(fakeImageSource(1024, 32));
        image.flushPending();
        expect(pixel(image, 3, 3)).toEqual([18, 52, 86, 255]);
        expect(update.mock.calls).toEqual([
            [0, 1],
            [32767, 32768],
            [32767, 32768],
            [1024, 1032],
            [2048, 2056],
            [],
        ]);
    });

    it("sizes itself to the source image's dimensions", () => {
        const image = AppImage.fromImage(fakeImageSource(10, 8));

        expect(image.size.x).toBe(10);
        expect(image.size.y).toBe(8);
    });

    /* The whole point of the buffer: `bytes` is the array handed to Pixi as a
     * BufferImageSource's resource, and it has to be a view onto the very
     * memory setPixel writes into rather than a snapshot of it. A copy here
     * would render as a canvas frozen at load time. */
    it("exposes the pixel buffer to the GPU without copying it", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        expect(image.bytes.buffer).toBe(image.buffer.buffer);
        expect(image.bytes.byteLength).toBe(4 * 4 * 4);

        image.setPixel(new Point(1, 1), new AppColor("#ff0000"));

        const index = (1 + 1 * 4) * 4;
        expect(Array.from(image.bytes.slice(index, index + 4))).toEqual([
            255, 0, 0, 255,
        ]);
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
            [1, 2],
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
                    color.toNumber(),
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
            [2, 4],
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
            color.toNumber(),
        );
    });

    it("fillRect clamps to the image bounds instead of writing out of range", () => {
        const image = AppImage.fromImage(fakeImageSource(3, 3));
        const color = new AppColor("#ffffff");

        expect(() =>
            image.fillRect(new Point(-5, -5), new Point(10, 10), color),
        ).not.toThrow();

        expect(image.getPixel(new Point(0, 0)).toNumber()).toBe(
            color.toNumber(),
        );
        expect(image.getPixel(new Point(2, 2)).toNumber()).toBe(
            color.toNumber(),
        );
    });

    it("update() redraws from scratch and replaces the pixels in place", () => {
        const image = AppImage.fromImage(fakeImageSource(2, 2));
        const buffer = image.buffer;
        const bytes = image.bytes;

        image.setPixel(new Point(0, 0), new AppColor("#ff0000"));
        image.update(fakeImageSource(2, 2));

        // the fake context's drawImage is a no-op, so a real redraw here
        // means the pixel setPixel touched is back to blank.
        expect(image.getPixel(new Point(0, 0)).alpha).toBe(0);

        /* And it must have landed in the same arrays. Swapping the buffer for
         * the newly decoded one instead of copying into it would leave the
         * texture source uploading from an array nothing writes to any more -
         * a canvas that goes on rendering the moment of the reload forever. */
        expect(image.buffer).toBe(buffer);
        expect(image.bytes).toBe(bytes);
    });

    it("update() replays what was written since beginJournal() on top of the snapshot", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 1));
        const red = new AppColor("#ff0000");
        const blue = new AppColor("#0000ff");

        // Before the reload started: the snapshot already has (or lacks) it.
        image.setPixel(new Point(0, 0), red);

        image.beginJournal();
        const reused = new Point(1, 0);
        image.setPixelPending(reused, red);
        reused.set(3, 0); // a caller reusing its Point must not move the replay
        image.setPixel(new Point(1, 0), blue); // later write to the same pixel wins
        image.fillRect(new Point(2, 0), new Point(2, 0), red);

        image.update(fakeImageSource(4, 1));

        expect(image.getPixel(new Point(0, 0)).alpha).toBe(0);
        expect(image.getPixel(new Point(1, 0)).toNumber()).toBe(
            blue.toNumber(),
        );
        expect(image.getPixel(new Point(2, 0)).toNumber()).toBe(red.toNumber());
        expect(image.getPixel(new Point(3, 0)).alpha).toBe(0);

        // Consumed: the next update() starts from a clean slate.
        image.update(fakeImageSource(4, 1));
        expect(image.getPixel(new Point(1, 0)).alpha).toBe(0);
    });

    it("endJournal() drops the record, for a reload that never updated", () => {
        const image = AppImage.fromImage(fakeImageSource(2, 1));

        image.beginJournal();
        image.setPixel(new Point(0, 0), new AppColor("#ff0000"));
        image.endJournal();
        image.update(fakeImageSource(2, 1));

        expect(image.getPixel(new Point(0, 0)).alpha).toBe(0);
    });

    it("update() announces a repaint", () => {
        const image = AppImage.fromImage(fakeImageSource(2, 2));
        const handler = watch(image);

        image.update(fakeImageSource(2, 2));

        expect(handler).toHaveBeenCalledTimes(1);
    });

    it("setPixel writes the pixel and announces a repaint", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));
        const handler = watch(image);

        image.setPixel(new Point(2, 3), new AppColor("#ff0000"));

        expect(pixel(image, 2, 3)).toEqual([255, 0, 0, 255]);
        expect(handler).toHaveBeenCalledTimes(1);
    });

    /* setPixelPending exists to keep a burst of incoming pixels from costing
     * one texture upload each. The writes themselves land immediately - they
     * go straight into the buffer - so what is being deferred, and coalesced,
     * is only the announcement. */
    it("coalesces a burst of pending writes into a single announcement", () => {
        const image = AppImage.fromImage(fakeImageSource(8, 8));
        const handler = watch(image);

        image.setPixelPending(new Point(0, 0), new AppColor("#ff0000"));
        image.setPixelPending(new Point(7, 6), new AppColor("#00ff00"));

        expect(handler).not.toHaveBeenCalled();

        image.flushPending();

        expect(pixel(image, 0, 0)).toEqual([255, 0, 0, 255]);
        expect(pixel(image, 7, 6)).toEqual([0, 255, 0, 255]);
        expect(handler).toHaveBeenCalledTimes(1);
    });

    it("a setPixel carries out whatever was left pending with it", () => {
        const image = AppImage.fromImage(fakeImageSource(8, 8));
        const handler = watch(image);

        image.setPixelPending(new Point(6, 6), new AppColor("#00ff00"));
        image.setPixel(new Point(1, 1), new AppColor("#ff0000"));

        expect(pixel(image, 1, 1)).toEqual([255, 0, 0, 255]);
        expect(pixel(image, 6, 6)).toEqual([0, 255, 0, 255]);
        expect(handler).toHaveBeenCalledTimes(1);
    });

    /* An upload is the expensive half of a repaint, so a flush with nothing
     * behind it must not order one. socket.events.ts re-reads the image from
     * the store when its rAF fires rather than capturing it at schedule time,
     * so an image swapped in between the two (an expansion, time travel) is
     * handed a flush for pixels that were written to its predecessor. */
    it("stays quiet when there is nothing pending to flush", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));
        const handler = watch(image);

        image.flushPending();
        image.flushPending();

        expect(handler).not.toHaveBeenCalled();
    });

    it("fillRect announces once for the whole region", () => {
        const image = AppImage.fromImage(fakeImageSource(5, 5));
        const handler = watch(image);

        image.fillRect(
            new Point(1, 1),
            new Point(3, 3),
            new AppColor("#00ff00"),
        );

        expect(pixel(image, 1, 1)).toEqual([0, 255, 0, 255]);
        expect(pixel(image, 3, 3)).toEqual([0, 255, 0, 255]);
        expect(pixel(image, 4, 4)).toEqual([0, 0, 0, 0]);
        expect(handler).toHaveBeenCalledTimes(1);
    });

    /* A coordinate that is not a real number can only be a bug upstream. The
     * write itself would go nowhere - a non-integer index on a typed array is
     * simply dropped - but fillRect's clamps carry NaN through Math.min/max
     * into loop bounds covering nothing, so both entry points refuse it up
     * front and, either way, the next write still has to land. */
    it.each([
        ["NaN", NaN],
        ["Infinity", Infinity],
    ])("drops a write at a %s coordinate", (_name, value) => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        image.setPixel(new Point(value, 1), new AppColor("#ff0000"));
        image.setPixel(new Point(2, 2), new AppColor("#00ff00"));

        expect(pixel(image, 2, 2)).toEqual([0, 255, 0, 255]);
    });

    it("drops a fill with a non-finite corner", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        image.fillRect(
            new Point(0, 0),
            new Point(NaN, 2),
            new AppColor("#ff0000"),
        );
        image.setPixel(new Point(1, 1), new AppColor("#00ff00"));

        expect(pixel(image, 1, 1)).toEqual([0, 255, 0, 255]);
    });

    /* The renderer reads `bytes` and never comes through here, but snapshot
     * export and the overlay sprites do, and they must not be handed a canvas
     * showing the state at some earlier read. */
    it("materialises a canvas that reflects writes made since the last one", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        image.setPixel(new Point(1, 1), new AppColor("#ff0000"));
        expect(drawn(image, 1, 1)).toEqual([255, 0, 0, 255]);

        image.setPixel(new Point(2, 2), new AppColor("#00ff00"));
        expect(drawn(image, 2, 2)).toEqual([0, 255, 0, 255]);
        expect(drawn(image, 1, 1)).toEqual([255, 0, 0, 255]);
    });

    it("keeps handing back the same canvas rather than building one per read", () => {
        const image = AppImage.fromImage(fakeImageSource(4, 4));

        expect(image.canvas).toBe(image.canvas);
    });
});
