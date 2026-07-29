import { UserRole } from "./Profile";
import type { BaseResponse } from "./Response";

export interface ApiPixel {
    color: string;
    x: number;
    y: number;
}

export interface PixelInfo {
    x: number;
    y: number;
    author:
        | (BaseResponse & {
              username: string;
              role: UserRole;
          })
        | null;
    color: number;
    tag:
        | (BaseResponse & {
              name: string;
              /**
               * Optional so this can deploy ahead of the backend - an older
               * server omits it and the chip renders in the default colour.
               */
              colour?: string | null;
          })
        | null;
    /**
     * Epoch ms of the placement, or null when the server cannot say.
     *
     * Optional so this can deploy ahead of the backend: an older server simply
     * omits the field, and the line is hidden either way.
     */
    placedAt?: number | null;
    /**
     * False when `placedAt` is only an *upper bound* - the pixel came back from
     * a canvas-expansion keyframe, which proves it already existed by then but
     * not when it was painted.
     */
    placedAtExact?: boolean;
}
