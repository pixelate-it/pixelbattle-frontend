import { Point } from "@classes/Point";
import { AppColor } from "./AppColor";

/** Straight-alpha RGBA shared with Planar. Exports use a lazy canvas copy. */
export class AppImage {
    public readonly size: Point;

    /**
     * RGBA, non-premultiplied, row-major.
     *
     * `Uint8ClampedArray` so an out-of-range component saturates the way
     * `ImageData` does rather than wrapping.
     */
    public readonly buffer: Uint8ClampedArray;

    /** A zero-copy view for WebGL uploads. */
    public readonly bytes: Uint8Array;

    private region?: (
        x: number,
        y: number,
        width: number,
        height: number,
    ) => void;

    private row = -1;
    private left = 0;
    private right = 0;

    // A row-major WS batch only needs one rectangle per continuous run.
    // The renderer can then coalesce adjacent rows into a single upload.
    private flushRow() {
        if (this.row < 0) return;

        this.region?.(this.left, this.row, this.right - this.left, 1);
        this.row = -1;
    }

    public trackRegions(callback: NonNullable<AppImage["region"]>) {
        this.row = -1;
        this.region = callback;

        return () => {
            if (this.region !== callback) return;

            this.row = -1;
            this.region = undefined;
        };
    }

    /**
     * Writes made since beginJournal(), replayed by the next update().
     *
     * A reload fetches a snapshot over the network while the socket keeps
     * writing live pixels into this buffer, and the snapshot was rendered
     * before whatever arrived during the trip - so update() overwriting the
     * buffer wholesale silently reverted every one of them, the player's own
     * fresh placement included, until something touched that pixel again.
     * Replaying them in order on top is safe even for writes the snapshot
     * already holds: the socket delivers in order, so the last write to a
     * pixel is the newest anyone has told us about.
     */
    private journal: (() => void)[] | null = null;

    private exportCanvas: HTMLCanvasElement | null = null;
    private exportContext: CanvasRenderingContext2D | null = null;
    /** Whether `exportCanvas` still reflects `buffer`. */
    private exportStale = true;

    private constructor(
        image: ImageBitmap | HTMLImageElement,
        private readonly isAlpha = true,
        public readonly blob?: Blob,
    ) {
        this.size = new Point(image.width, image.height);
        this.buffer = AppImage.decode(image, this.size, isAlpha);
        this.bytes = new Uint8Array(
            this.buffer.buffer,
            this.buffer.byteOffset,
            this.buffer.byteLength,
        );
    }

    /**
     * Reads an image source's pixels out through a scratch canvas.
     *
     * A canvas is still the only way at a decoded image's bytes, but it is
     * needed once per load rather than once per repaint - this one is dropped
     * as soon as the pixels are out of it.
     */
    private static decode(
        image: ImageBitmap | HTMLImageElement,
        size: Point,
        isAlpha: boolean,
    ): Uint8ClampedArray {
        const canvas = document.createElement("canvas");
        canvas.width = size.x;
        canvas.height = size.y;

        const ctx = canvas.getContext("2d", {
            willReadFrequently: false,
            alpha: isAlpha,
        })!;
        ctx.drawImage(image, 0, 0);

        return ctx.getImageData(0, 0, size.x, size.y).data;
    }

    /** Materialize the canvas lazily for export. */
    public get canvas(): HTMLCanvasElement {
        if (!this.exportCanvas) {
            this.exportCanvas = document.createElement("canvas");
            this.exportCanvas.width = this.size.x;
            this.exportCanvas.height = this.size.y;

            this.exportContext = this.exportCanvas.getContext("2d", {
                willReadFrequently: false,
                alpha: this.isAlpha,
            })!;
        }

        if (this.exportStale) {
            const ctx = this.exportContext!;

            /* `createImageData` rather than `new ImageData(this.buffer, ...)`,
             * which would share the memory and save the copy: the constructor
             * is not available everywhere this runs, and this path is rare
             * enough that a copy of it is not worth the fallback. */
            const data = ctx.createImageData(this.size.x, this.size.y);
            data.data.set(this.buffer);
            ctx.putImageData(data, 0, 0);

            this.exportStale = false;
        }

        return this.exportCanvas;
    }

    public getPixel(point: Point): AppColor {
        const data = this.buffer;
        const index = (point.x + point.y * this.size.x) * 4;

        return new AppColor(
            new Uint8Array([
                data[index],
                data[index + 1],
                data[index + 2],
                data[index + 3],
            ]),
        );
    }

    /** Starts recording writes for the next update() to replay. */
    public beginJournal(): void {
        this.journal = [];
    }

    /** Stops recording, for a reload that ended without an update(). */
    public endJournal(): void {
        this.journal = null;
    }

    public update(image: HTMLImageElement): AppImage {
        // Keep the buffer shared with the current surface.
        this.buffer.set(AppImage.decode(image, this.size, this.isAlpha));

        const journal = this.journal;
        this.journal = null;

        // The full upload includes pending rows and all edits replayed below.
        this.row = -1;
        this.exportStale = true;

        if (journal?.length) {
            const region = this.region;
            this.region = undefined;

            try {
                for (const write of journal) write();
            } finally {
                this.region = region;
            }
        }

        this.region?.(0, 0, this.size.x, this.size.y);

        return this;
    }

    public static async fromBlob(blob: Blob, isAlpha?: boolean) {
        const bitmap = await createImageBitmap(blob);
        try {
            return new AppImage(bitmap, isAlpha, blob);
        } finally {
            bitmap.close();
        }
    }

    public static fromImage(image: HTMLImageElement, isAlpha?: boolean) {
        const instance = new AppImage(image, isAlpha);
        return instance;
    }

    public static async fromURL(
        url: string,
        isAlpha?: boolean,
    ): Promise<AppImage> {
        const response = await fetch(url);
        const blob = await response.blob();

        return this.fromBlob(blob, isAlpha);
    }

    public static async fromCanvas(
        canvas: HTMLCanvasElement,
        isAlpha?: boolean,
    ): Promise<AppImage> {
        const blob = await new Promise<Blob>((resolve) => {
            canvas.toBlob((blob) => resolve(blob!));
        });

        return this.fromBlob(blob, isAlpha);
    }

    // Pixel art stays legible when magnified with nearest-neighbor sampling.
    public static async placeholder(size: Point) {
        const canvas = document.createElement("canvas");
        canvas.width = size.x;
        canvas.height = size.y;

        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#282828";
        ctx.fillRect(0, 0, size.x, size.y);

        this.drawWarningIcon(ctx, size);

        return this.fromCanvas(canvas, false);
    }

    private static drawWarningIcon(ctx: CanvasRenderingContext2D, size: Point) {
        const COLS = 16;
        const ROWS = 8;
        const CELL = 10;
        const ART_WIDTH = COLS * CELL;
        const ART_HEIGHT = ROWS * CELL;

        const offsetX = Math.round((size.x - ART_WIDTH) / 2);
        const offsetY = Math.round((size.y - ART_HEIGHT) / 2);
        const centerCol = (COLS - 1) / 2;

        const TRIANGLE = "#f5c842";
        const MARK = "#282828";

        const paint = (col: number, row: number, color: string) => {
            ctx.fillStyle = color;
            ctx.fillRect(
                offsetX + col * CELL,
                offsetY + row * CELL,
                CELL,
                CELL,
            );
        };

        // grows by two columns per row, reaching the full width at the base
        for (let row = 0; row < ROWS; row++) {
            const halfWidth = row + 0.5;
            for (let col = 0; col < COLS; col++) {
                if (Math.abs(col - centerCol) <= halfWidth) {
                    paint(col, row, TRIANGLE);
                }
            }
        }

        // punch an exclamation mark out of the solid triangle: a bar, a
        // one-row gap, then a dot
        const markCols = [Math.floor(centerCol), Math.ceil(centerCol)];
        for (const row of [1, 2, 3, 4, 6]) {
            for (const col of markCols) {
                paint(col, row, MARK);
            }
        }
    }

    private writePixel(point: Point, color: AppColor): void {
        this.write(point.x, point.y, color.toNumber(), color.alpha * 255);
    }

    private write(x: number, y: number, rgb: number, alpha: number) {
        const width = this.size.x;
        if (
            !Number.isInteger(x) ||
            !Number.isInteger(y) ||
            x < 0 ||
            y < 0 ||
            x >= width ||
            y >= this.size.y
        )
            return;

        const index = x + y * width;
        const offset = index * 4;
        const data = this.buffer;
        data[offset] = (rgb >>> 16) & 255;
        data[offset + 1] = (rgb >>> 8) & 255;
        data[offset + 2] = rgb & 255;
        data[offset + 3] = alpha;
        if (this.region) {
            if (y !== this.row || x !== this.right) {
                this.flushRow();
                this.row = y;
                this.left = x;
            }

            this.right = x + 1;
        }

        this.exportStale = true;
    }

    /** Packed, opaque RGB from the wire. No Point or Color per pixel. */
    public setRgbPending(x: number, y: number, rgb: number) {
        this.write(x, y, rgb, 255);
        if (this.journal) this.record(() => this.write(x, y, rgb, 255));
    }

    /** Records a write for replay, while a reload is in flight. */
    private record(write: () => void): void {
        this.journal?.push(write);
    }

    public setPixel(point: Point, color: AppColor): void {
        this.writePixel(point, color);
        this.recordPixel(point, color);
        this.flushRow();
    }

    // Writes into the shared buffer without announcing a repaint - use this
    // for high-frequency writes (e.g. a burst of incoming socket pixels) and
    // pair it with flushPending() to coalesce many writes into one upload.
    public setPixelPending(point: Point, color: AppColor): void {
        this.writePixel(point, color);
        this.recordPixel(point, color);
    }

    private recordPixel(point: Point, color: AppColor): void {
        if (!this.journal) return;

        // Copied: a caller is free to reuse its Point after the call.
        const at = new Point(point.x, point.y);
        this.record(() => this.writePixel(at, color));
    }

    public flushPending(): void {
        this.flushRow();
    }

    public fillRect(start: Point, end: Point, color: AppColor): void {
        // Same reasoning as writePixel: a non-finite bound survives the clamps
        // below and leaves the loop covering nothing at all.
        if (
            !Number.isInteger(start.x) ||
            !Number.isInteger(start.y) ||
            !Number.isInteger(end.x) ||
            !Number.isInteger(end.y)
        )
            return;

        this.writeRect(start, end, color);

        if (this.journal) {
            const from = new Point(start.x, start.y);
            const to = new Point(end.x, end.y);
            this.record(() => this.writeRect(from, to, color));
        }

        this.flushRow();
    }

    private writeRect(start: Point, end: Point, color: AppColor): void {
        const data = this.buffer;
        const [r, g, b] = color.toUint8RgbArray();
        const a = color.alpha * 255;

        const minX = Math.max(0, Math.min(start.x, end.x));
        const maxX = Math.min(this.size.x - 1, Math.max(start.x, end.x));
        const minY = Math.max(0, Math.min(start.y, end.y));
        const maxY = Math.min(this.size.y - 1, Math.max(start.y, end.y));

        if (minX > maxX || minY > maxY) return;
        this.exportStale = true;
        for (let y = minY; y <= maxY; y++) {
            const row = y * this.size.x;
            for (let x = minX; x <= maxX; x++) {
                const index = (row + x) * 4;

                data[index] = r;
                data[index + 1] = g;
                data[index + 2] = b;
                data[index + 3] = a;
            }
        }

        this.region?.(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }
}
