import { Point } from "pixi.js";
import { AppColor } from "./AppColor";

export class AppImage {
    public readonly size: Point;
    public readonly canvas = document.createElement("canvas");
    private readonly ctx: CanvasRenderingContext2D;
    private _imageData: ImageData | null = null;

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

    public static async placeholder(size: Point, text: string) {
        const canvas = document.createElement("canvas");
        canvas.width = size.x;
        canvas.height = size.y;

        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#282828";
        ctx.fillRect(0, 0, size.x, size.y);

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `${Math.max(8, Math.round(size.x / 16))}px sans-serif`;
        ctx.fillText(text, size.x / 2, size.y / 2, size.x - size.x / 10);

        return this.fromCanvas(canvas, false);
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

    public setPixel(point: Point, color: AppColor): void {
        const data = this.buffer;
        const [r, g, b] = color.toUint8RgbArray();
        const index = (point.x + point.y * this.size.x) * 4;

        data[index] = r;
        data[index + 1] = g;
        data[index + 2] = b;
        data[index + 3] = color.alpha * 255;

        this.ctx.putImageData(this.cachedImageData, 0, 0);
        this.canvas.dispatchEvent(
            new Event("update", { bubbles: false, cancelable: false })
        );
    }

    public fillRect(start: Point, end: Point, color: AppColor): void {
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

        // One putImageData for the whole region instead of routing through
        // setPixel per-cell, which would repaint the entire canvas once per
        // pixel - prohibitively slow for a large filled area.
        this.ctx.putImageData(this.cachedImageData, 0, 0);
        this.canvas.dispatchEvent(
            new Event("update", { bubbles: false, cancelable: false })
        );
    }
}
