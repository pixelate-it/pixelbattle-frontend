import { describe, it, expect, beforeEach } from "vitest";
import { Point } from "@classes/Point";
import { pickColorAt } from "./pickColorAt";
import { AppColor } from "@classes";
import { OverlayViewMode, useOverlayStore, usePlaceStore } from "@stores";
import type { AppImage } from "@classes";
import type { AppOverlay } from "@classes";

const BASE_COLOR = new AppColor("#111111");
const OVERLAY_COLOR = new AppColor("#eeeeee");

// AppImage's constructor is private (only reachable via a canvas-backed
// factory that doesn't work in jsdom), so a plain object standing in for
// the bits pickColorAt actually reads is the only practical fixture here.
function fakeImage(getPixel: (point: Point) => AppColor, size = 10) {
    return {
        size: new Point(size, size),
        getPixel,
    } as unknown as AppImage;
}

function fakeOverlay(overrides: {
    position?: Point;
    size?: number;
    overlayAlpha?: number;
}): AppOverlay {
    const position = overrides.position ?? new Point(0, 0);
    const size = overrides.size ?? 10;
    const overlayAlpha = overrides.overlayAlpha ?? 1;

    return {
        position,
        image: fakeImage(() => new AppColor([1, 1, 1, overlayAlpha]), size),
        getPixel: () => OVERLAY_COLOR,
        // useOverlayStore's persist middleware serializes every overlay
        // via toJSON() on each setState - a real value isn't needed here,
        // just something that won't throw.
        toJSON: () => ({}),
    } as unknown as AppOverlay;
}

describe("pickColorAt", () => {
    beforeEach(() => {
        usePlaceStore.setState({
            image: fakeImage(() => BASE_COLOR),
        });
        useOverlayStore.setState({
            overlays: [],
            current: -1,
            viewMode: OverlayViewMode.Single,
        });
    });

    it("reads straight from the base image when no overlay is active", () => {
        expect(pickColorAt(new Point(5, 5)).equals(BASE_COLOR)).toBe(true);
    });

    it("reads from the current overlay in Single mode when the point is inside it and opaque", () => {
        useOverlayStore.setState({
            overlays: [fakeOverlay({})],
            current: 0,
            viewMode: OverlayViewMode.Single,
        });

        expect(pickColorAt(new Point(5, 5)).equals(OVERLAY_COLOR)).toBe(true);
    });

    it("falls back to the base image outside the overlay's bounds", () => {
        useOverlayStore.setState({
            overlays: [fakeOverlay({ position: new Point(20, 20) })],
            current: 0,
            viewMode: OverlayViewMode.Single,
        });

        expect(pickColorAt(new Point(5, 5)).equals(BASE_COLOR)).toBe(true);
    });

    it("falls back to the base image where the overlay pixel is fully transparent", () => {
        useOverlayStore.setState({
            overlays: [fakeOverlay({ overlayAlpha: 0 })],
            current: 0,
            viewMode: OverlayViewMode.Single,
        });

        expect(pickColorAt(new Point(5, 5)).equals(BASE_COLOR)).toBe(true);
    });

    it("ignores overlays entirely in Single mode if none is selected as current", () => {
        useOverlayStore.setState({
            overlays: [fakeOverlay({})],
            current: -1,
            viewMode: OverlayViewMode.Single,
        });

        expect(pickColorAt(new Point(5, 5)).equals(BASE_COLOR)).toBe(true);
    });

    it("in All mode, picks from the topmost overlay covering the point", () => {
        const bottom = fakeOverlay({});
        const top = fakeOverlay({});
        // Distinguish the two overlays' contribution independently of the
        // shared OVERLAY_COLOR fixture above.
        const TOP_COLOR = new AppColor("#00ff00");
        top.getPixel = () => TOP_COLOR;

        useOverlayStore.setState({
            overlays: [bottom, top],
            current: 0,
            viewMode: OverlayViewMode.All,
        });

        expect(pickColorAt(new Point(5, 5)).equals(TOP_COLOR)).toBe(true);
    });

    it("in All mode, falls through to a lower overlay if the top one doesn't cover the point", () => {
        const bottom = fakeOverlay({});
        const top = fakeOverlay({ position: new Point(50, 50) });

        useOverlayStore.setState({
            overlays: [bottom, top],
            current: 0,
            viewMode: OverlayViewMode.All,
        });

        expect(pickColorAt(new Point(5, 5)).equals(OVERLAY_COLOR)).toBe(true);
    });
});
