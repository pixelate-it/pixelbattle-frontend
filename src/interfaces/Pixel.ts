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
    /**
     * Set instead of `author` when a game mode painted this pixel.
     *
     * Optional so this can deploy either way round: an older server never
     * sends it, and a mode's pixel simply reads as unauthored - which is what
     * it did before there were modes.
     */
    system?: {
        id: string;
        /** The mode's own name, in Russian - run it through `t()`. */
        name: string;
        /** 0x00RRGGBB, from the mode's manifest. */
        accent: number;
    } | null;
    color: number;
    tag:
        | (BaseResponse & {
              name: string;
              /**
               * Optional so this can deploy ahead of the backend - an older
               * server omits it and the chip renders in the default color.
               */
              color?: string | null;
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
