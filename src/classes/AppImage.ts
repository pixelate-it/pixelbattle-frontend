import { Point } from "pixi.js";
import { AppColor } from "./AppColor";

export class AppImage {
    public readonly size: Point;
    public readonly canvas = document.createElement("canvas");
    private readonly ctx: CanvasRenderingContext2D;
    private _imageData: ImageData | null = null;
    /**
     * The region written since the last commit, as inclusive bounds, or null
     * when there is nothing to publish.
     *
     * Kept as a rectangle rather than a flag because `putImageData` copies
     * whatever region it is given: without one it re-copies the entire buffer
     * to publish a single pixel, which on a 1000x1000 canvas is 4 MB of memcpy
     * per repaint - and on a busy canvas that is once per frame.
     */
    private pending: {
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
    } | null = null;

    private constructor(
        image: ImageBitmap | HTMLImageElement,
        private readonly isAlpha = true,
        public readonly blob?: Blob
    ) {
        this.canvas.width = image.width;
        this.canvas.height = image.height;

        this.ctx = this.canvas.getContext("2d", {
            willReadFrequently: false,
            alpha: this.isAlpha
        })!;
        this.ctx.drawImage(image, 0, 0);

        this.size = new Point(image.width, image.height);
    }

    private get cachedImageData(): ImageData {
        if (!this._imageData) {
            this._imageData = this.ctx.getImageData(
                0,
                0,
                this.canvas.width,
                this.canvas.height
            );
        }
        return this._imageData;
    }

    public get imageData(): ImageData {
        return this.cachedImageData;
    }

    public get buffer(): Uint8ClampedArray {
        return this.cachedImageData.data;
    }

    public update(image: HTMLImageElement): AppImage {
        this.ctx.clearRect(0, 0, this.size.x, this.size.y);
        this._imageData = null;
        // Whatever was waiting to be published is in the snapshot being drawn
        // here, or superseded by it - either way it no longer names a region
        // worth copying back out of a buffer that has been thrown away.
        this.pending = null;
        this.ctx.drawImage(image, 0, 0);
        this.canvas.dispatchEvent(
            new Event("update", { bubbles: false, cancelable: false })
        );
        return this;
    }

    public static async fromBlob(blob: Blob, isAlpha?: boolean) {
        const bitmap = await createImageBitmap(blob);
        const instance = new AppImage(bitmap, isAlpha, blob);

        return instance;
    }

    public static fromImage(image: HTMLImageElement, isAlpha?: boolean) {
        const instance = new AppImage(image, isAlpha);
        return instance;
    }

    public static async fromURL(
        url: string,
        isAlpha?: boolean
    ): Promise<AppImage> {
        const response = await fetch(url);
        const blob = await response.blob();

        return this.fromBlob(blob, isAlpha);
    }

    public static async fromCanvas(
        canvas: HTMLCanvasElement,
        isAlpha?: boolean
    ): Promise<AppImage> {
        const blob = await new Promise<Blob>((resolve) => {
            canvas.toBlob((blob) => resolve(blob!));
        });

        return this.fromBlob(blob, isAlpha);
    }

    // The canvas this backs is always rendered with Pixi's "nearest"
    // scaleMode (correct for real placed pixels), which makes text drawn
    // onto it look blocky once zoomed - so instead of text, this draws a
    // 160x80 pixel-art warning icon, which is designed to read correctly
    // under blocky nearest-neighbor scaling.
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
                CELL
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

    public getPixel(point: Point): AppColor {
        const data = this.buffer;
        const index = (point.x + point.y * this.size.x) * 4;

        return new AppColor(
            new Uint8Array([
                data[index],
                data[index + 1],
                data[index + 2],
                data[index + 3]
            ])
        );
    }

    /** Grows the region waiting to be published. Bounds are inclusive. */
    private markPending(
        minX: number,
        minY: number,
        maxX: number = minX,
        maxY: number = minY
    ): void {
        // Clamped, since putImageData is given these directly and a caller
        // that walked off the canvas would otherwise publish a region that
        // isn't there.
        const x0 = Math.max(0, Math.min(minX, this.size.x - 1));
        const y0 = Math.max(0, Math.min(minY, this.size.y - 1));
        const x1 = Math.max(x0, Math.min(maxX, this.size.x - 1));
        const y1 = Math.max(y0, Math.min(maxY, this.size.y - 1));

        if (!this.pending) {
            this.pending = { minX: x0, minY: y0, maxX: x1, maxY: y1 };
            return;
        }

        this.pending.minX = Math.min(this.pending.minX, x0);
        this.pending.minY = Math.min(this.pending.minY, y0);
        this.pending.maxX = Math.max(this.pending.maxX, x1);
        this.pending.maxY = Math.max(this.pending.maxY, y1);
    }

    /** Publishes the pending region to the canvas and announces the repaint. */
    private commit(): void {
        if (!this.pending) return;

        const { minX, minY, maxX, maxY } = this.pending;

        this.ctx.putImageData(
            this.cachedImageData,
            0,
            0,
            minX,
            minY,
            maxX - minX + 1,
            maxY - minY + 1
        );
        this.canvas.dispatchEvent(
            new Event("update", { bubbles: false, cancelable: false })
        );
        this.pending = null;
    }

    private writePixel(point: Point, color: AppColor): void {
        /* A coordinate that is not a real number can only be a bug upstream,
         * and it must not be allowed this far: Math.min/Math.max carry NaN
         * straight through the clamps in markPending, so a single bad write
         * poisons the pending rectangle and every commit from then on throws
         * out of putImageData - "Argument 4 is not a finite value" - which
         * stops the canvas repainting at all until the image is replaced. One
         * dropped pixel is the cheaper failure. */
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;

        const data = this.buffer;
        const [r, g, b] = color.toUint8RgbArray();
        const index = (point.x + point.y * this.size.x) * 4;

        data[index] = r;
        data[index + 1] = g;
        data[index + 2] = b;
        data[index + 3] = color.alpha * 255;

        this.markPending(point.x, point.y);
    }

    public setPixel(point: Point, color: AppColor): void {
        this.writePixel(point, color);
        // Commits anything written via setPixelPending() and not yet flushed
        // along with it - they share the one pending region.
        this.commit();
    }

    // Writes into the shared buffer without touching the canvas - use this
    // for high-frequency writes (e.g. a burst of incoming socket pixels) and
    // pair it with flushPending() to coalesce many writes into one repaint.
    public setPixelPending(point: Point, color: AppColor): void {
        this.writePixel(point, color);
    }

    public flushPending(): void {
        this.commit();
    }

    public fillRect(start: Point, end: Point, color: AppColor): void {
        // Same reasoning as writePixel: a non-finite bound survives the clamps
        // below and takes the canvas with it.
        if (
            !Number.isFinite(start.x) ||
            !Number.isFinite(start.y) ||
            !Number.isFinite(end.x) ||
            !Number.isFinite(end.y)
        )
            return;

        const data = this.buffer;
        const [r, g, b] = color.toUint8RgbArray();
        const a = color.alpha * 255;

        const minX = Math.max(0, Math.min(start.x, end.x));
        const maxX = Math.min(this.size.x - 1, Math.max(start.x, end.x));
        const minY = Math.max(0, Math.min(start.y, end.y));
        const maxY = Math.min(this.size.y - 1, Math.max(start.y, end.y));

        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const index = (x + y * this.size.x) * 4;

                data[index] = r;
                data[index + 1] = g;
                data[index + 2] = b;
                data[index + 3] = a;
            }
        }

        // One commit for the whole region instead of routing through setPixel
        // per cell, which would repaint once per pixel - prohibitively slow
        // for a large filled area.
        this.markPending(minX, minY, maxX, maxY);
        this.commit();
    }
}
