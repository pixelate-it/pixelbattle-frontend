import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Point } from "pixi.js";
import { placePixel } from "./PlacePixelPlacer";
import { AppColor, appWebSocket } from "@classes";
import {
    useCooldownStore,
    useProfileStore,
    useInfoStore,
    usePlaceStore,
    usePaletteStore,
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
        getPixel: () => EXISTING_COLOR,
    } as unknown as AppImage;
}

function fakeView() {
    return {
        setSquare: vi.fn(),
        revertSquare: vi.fn(),
    } as unknown as PlaceView & {
        setSquare: ReturnType<typeof vi.fn>;
        revertSquare: ReturnType<typeof vi.fn>;
    };
}

function readyToPlace() {
    // `until`, not `reqId` - the gate is the deadline, so a stale one left by
    // a previous test would keep the next one on cooldown.
    useCooldownStore.setState({ reqId: 0, until: 0, lastFrameAt: 0 });
    useProfileStore.setState({
        user: { banned: null } as unknown as ProfileInfo,
    });
    useInfoStore.setState({
        info: { ended: false } as unknown as GameInfo,
    });
    usePlaceStore.setState({ image: fakeImage() });
    usePaletteStore.setState({ selected: SELECTED_COLOR });
}

describe("placePixel", () => {
    afterEach(() => {
        // useCooldownStore is a module-level singleton, so a spy installed
        // on one of its methods (e.g. `cancel`) would otherwise leak into
        // later tests instead of wrapping the real implementation again.
        vi.restoreAllMocks();
    });

    beforeEach(() => {
        readyToPlace();
        vi.spyOn(appWebSocket, "ready", "get").mockReturnValue(true);
        vi.spyOn(appWebSocket, "putPixel").mockResolvedValue(undefined);
    });

    it("rejects with Cooldown while the deadline has not passed", () => {
        /* The deadline is what gates a placement, not whether a frame happens
         * to be scheduled - a hidden tab delivers none and the wait still has
         * to be honoured (and, once it is over, lifted). */
        useCooldownStore.setState({
            reqId: 0,
            until: Date.now() + 1000,
        });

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
            user: { banned: "rules violation" } as unknown as ProfileInfo,
        });

        expect(placePixel(fakeView(), new Point(0, 0))).toBe("Banned");
    });

    it("rejects with NoConnection when the socket is not ready", () => {
        vi.spyOn(appWebSocket, "ready", "get").mockReturnValue(false);

        expect(placePixel(fakeView(), new Point(0, 0))).toBe("NoConnection");
    });

    it("optimistically draws the selected color and sends the pixel's coordinate", () => {
        const view = fakeView();
        const point = new Point(3, 4);

        const reason = placePixel(view, point);

        expect(reason).toBeUndefined();
        expect(view.setSquare).toHaveBeenCalledWith(point, SELECTED_COLOR);
        /* The canvas in this fixture sits on the origin, so the pointer's
         * position in the image and the pixel's coordinate are the same pair -
         * see the case below for where they part company. */
        expect(appWebSocket.putPixel).toHaveBeenCalledWith(
            { x: 3, y: 4 },
            SELECTED_COLOR,
        );
    });

    /* The one thing the canvas' corner is for on this path. The pointer says
     * where in the image it is; the server has to be told which pixel that is,
     * and on a canvas expanded left or up those differ by the whole expansion.
     * Sending the render position would paint somewhere else entirely. */
    it("sends the coordinate, not the offset into the image", () => {
        useInfoStore.setState({
            info: {
                ...useInfoStore.getState().info!,
                canvas: { width: 10, height: 10, minX: -4, minY: -6 },
            },
        } as never);

        placePixel(fakeView(), new Point(3, 4));

        expect(appWebSocket.putPixel).toHaveBeenCalledWith(
            { x: -1, y: -2 },
            SELECTED_COLOR,
        );
    });

    /* `info.canvas` moves at once on a resize; the image only once the new
     * snapshot is in. In between, the new corner would send the click to a
     * pixel the player was not pointing at. */
    it("places nothing while the image on screen is not the canvas' new size", () => {
        useInfoStore.setState({
            info: {
                ...useInfoStore.getState().info!,
                canvas: { width: 60, height: 10, minX: -50, minY: 0 },
            },
        } as never);

        const view = fakeView();
        expect(placePixel(view, new Point(3, 4))).toBeUndefined();
        expect(view.setSquare).not.toHaveBeenCalled();
        expect(appWebSocket.putPixel).not.toHaveBeenCalled();
    });

    it("does not revert onto an image a resize has replaced since", async () => {
        let reject: (err: Error) => void = () => {};
        vi.spyOn(appWebSocket, "putPixel").mockReturnValue(
            new Promise((_, no) => (reject = no)),
        );

        const view = fakeView();
        placePixel(view, new Point(3, 4));

        usePlaceStore.setState({ image: fakeImage(12) });
        reject(new Error("ack timeout"));
        await Promise.resolve();
        await Promise.resolve();

        expect(view.revertSquare).not.toHaveBeenCalled();
    });

    it("reverts the optimistic draw without re-triggering a placement, and cancels the local cooldown, on a network-level failure", async () => {
        vi.spyOn(appWebSocket, "putPixel").mockRejectedValue(
            new Error("pixel ack timeout"),
        );

        const view = fakeView();
        const point = new Point(1, 1);

        placePixel(view, point);
        // Simulate the cooldown that PlaceContainer's "place"-event listener
        // would have started as a side effect of the (real, non-reverting)
        // optimistic paint above - placePixel itself doesn't start it.
        useCooldownStore.setState({
            reqId: 1,
            until: Date.now() + 1000,
        });
        // The rollback runs in the putPixel().catch() handler, which
        // settles on a microtask after this synchronous call returns.
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(view.setSquare).toHaveBeenCalledTimes(1);
        expect(view.setSquare).toHaveBeenCalledWith(point, SELECTED_COLOR);
        expect(view.revertSquare).toHaveBeenCalledWith(point, EXISTING_COLOR);

        // No authoritative `until` was ever received for this attempt, so
        // the fabricated local cooldown must be cleared, not left running.
        expect(useCooldownStore.getState().reqId).toBe(0);
        expect(useCooldownStore.getState().until).toBe(0);
    });

    it("reverts the draw and clears the cooldown when the server refuses for another reason", async () => {
        // GAME_NOT_RUNNING: nothing was placed, so nothing should be owed.
        vi.spyOn(appWebSocket, "putPixel").mockRejectedValue({
            code: 300,
            details: {},
        });

        const view = fakeView();
        const point = new Point(1, 1);

        placePixel(view, point);
        useCooldownStore.setState({ reqId: 1, until: Date.now() + 1000 });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(view.revertSquare).toHaveBeenCalledWith(point, EXISTING_COLOR);
        expect(useCooldownStore.getState().reqId).toBe(0);
        expect(useCooldownStore.getState().until).toBe(0);
    });

    it("reverts the optimistic draw but leaves the local cooldown alone on a cooldown refusal (already synced elsewhere)", async () => {
        // A decoded proto Error, not a JS Error - mirrors what
        // AppWebSocket.settlePending rejects with for a real server error.
        vi.spyOn(appWebSocket, "putPixel").mockRejectedValue({
            code: 201,
        });

        const view = fakeView();
        const point = new Point(1, 1);

        placePixel(view, point);
        const activeCooldown = {
            reqId: 1,
            until: Date.now() + 1000,
        };
        useCooldownStore.setState(activeCooldown);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(view.revertSquare).toHaveBeenCalledWith(point, EXISTING_COLOR);
        // AppWebSocket's own onMessage handler is what applies the real
        // `until` for a server rejection - placePixel's catch handler must
        // not touch the cooldown state at all in this case.
        expect(useCooldownStore.getState().reqId).toBe(activeCooldown.reqId);
        expect(useCooldownStore.getState().until).toBe(activeCooldown.until);
    });
});
