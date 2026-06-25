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
          })
        | null;
}
