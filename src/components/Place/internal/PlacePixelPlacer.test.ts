import { describe, it, expect, beforeEach, vi } from "vitest";
import { Point } from "pixi.js";
import { placePixel } from "./PlacePixelPlacer";
import { AppColor, appWebSocket } from "@classes";
import {
    useCooldownStore,
    useProfileStore,
    useInfoStore,
    usePlaceStore,
    usePaletteStore
} from "@stores";
import type { AppImage } from "@classes";
import type { ProfileInfo } from "@interfaces";
import type { GameInfo } from "@interfaces";
import type { PlaceView } from "./PlaceView";

const SELECTED_COLOR = new AppColor("#123456");
const EXISTING_COLOR = new AppColor("#654321");

function fakeImage(size = 10) {
    return {
        size: new Point(size, size),
        getPixel: () => EXISTING_COLOR
    } as unknown as AppImage;
}

function fakeView() {
    return { setSquare: vi.fn() } as unknown as PlaceView & {
        setSquare: ReturnType<typeof vi.fn>;
    };
}

function readyToPlace() {
    useCooldownStore.setState({ reqId: 0 });
    useProfileStore.setState({
        user: { banned: null } as unknown as ProfileInfo
    });
    useInfoStore.setState({
        info: { ended: false } as unknown as GameInfo
    });
    usePlaceStore.setState({ image: fakeImage() });
    usePaletteStore.setState({ selected: SELECTED_COLOR });
}

describe("placePixel", () => {
    beforeEach(() => {
        readyToPlace();
        vi.spyOn(appWebSocket, "closed", "get").mockReturnValue(false);
        vi.spyOn(appWebSocket, "putPixel").mockResolvedValue(undefined);
    });

    it("rejects with Cooldown while a cooldown request is in flight", () => {
        useCooldownStore.setState({ reqId: 1 });

        expect(placePixel(fakeView(), new Point(0, 0))).toBe("Cooldown");
    });

    it("rejects with 'Not logged' when there's no authenticated user", () => {
        useProfileStore.setState({ user: null });

        expect(placePixel(fakeView(), new Point(0, 0))).toBe("Not logged");
    });

    it("does nothing (no reason, no placement) when info or image hasn't loaded yet", () => {
        useInfoStore.setState({ info: null });

        const view = fakeView();
        expect(placePixel(view, new Point(0, 0))).toBeUndefined();
        expect(view.setSquare).not.toHaveBeenCalled();
        expect(appWebSocket.putPixel).not.toHaveBeenCalled();
    });

    it("rejects with 'Game ended' once the game has ended", () => {
        useInfoStore.setState({ info: { ended: true } as unknown as GameInfo });

        expect(placePixel(fakeView(), new Point(0, 0))).toBe("Game ended");
    });

    it("rejects with Banned for a banned user", () => {
        useProfileStore.setState({
            user: { banned: "rules violation" } as unknown as ProfileInfo
        });

        expect(placePixel(fakeView(), new Point(0, 0))).toBe("Banned");
    });

    it("rejects with NoConnection when the socket is closed", () => {
        vi.spyOn(appWebSocket, "closed", "get").mockReturnValue(true);

        expect(placePixel(fakeView(), new Point(0, 0))).toBe("NoConnection");
    });

    it("optimistically draws the selected color and sends the flattened pixel index", () => {
        const view = fakeView();
        const point = new Point(3, 4);

        const reason = placePixel(view, point);

        expect(reason).toBeUndefined();
        expect(view.setSquare).toHaveBeenCalledWith(point, SELECTED_COLOR);
        // Index into the flat pixel buffer: x + y * width.
        expect(appWebSocket.putPixel).toHaveBeenCalledWith(
            3 + 4 * 10,
            SELECTED_COLOR
        );
    });

    it("reverts the optimistic draw if the server rejects the pixel", async () => {
        vi.spyOn(appWebSocket, "putPixel").mockRejectedValue(
            new Error("rejected")
        );

        const view = fakeView();
        const point = new Point(1, 1);

        placePixel(view, point);
        // The rollback runs in the putPixel().catch() handler, which
        // settles on a microtask after this synchronous call returns.
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(view.setSquare).toHaveBeenNthCalledWith(
            1,
            point,
            SELECTED_COLOR
        );
        expect(view.setSquare).toHaveBeenNthCalledWith(
            2,
            point,
            EXISTING_COLOR
        );
    });
});
