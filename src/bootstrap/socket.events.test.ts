import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Point } from "pixi.js";
import type { AppColor, AppImage } from "@classes";
import type { GameInfo, ProfileInfo } from "@interfaces";
import { GameStatus, UserRole } from "@interfaces";
import {
    useCooldownStore,
    useInfoStore,
    usePlaceStore,
    useProfileStore,
    useTimeTravelStore,
} from "@stores";
import { bus } from "@utils/events";

// Registers the handlers under test on the bus (side-effect-only module).
import "./socket.events";

/**
 * Stands in for AppImage: the real one needs a 2D context jsdom doesn't have
 * (see AppImage.test.ts), and what matters here is only *which* writes the
 * handler makes, not how they land in a pixel buffer.
 */
function fakeImage(width: number, height: number) {
    return {
        size: new Point(width, height),
        setPixelPending: vi.fn(),
        flushPending: vi.fn(),
        fillRect: vi.fn(),
    };
}

type FakeImage = ReturnType<typeof fakeImage>;

function install(
    image: FakeImage,
    canvas = image.size,
    corner = { x: 0, y: 0 },
) {
    usePlaceStore.setState({ image: image as unknown as AppImage });
    useInfoStore.setState({
        info: {
            canvas: {
                width: canvas.x,
                height: canvas.y,
                minX: corner.x,
                minY: corner.y,
            },
            status: GameStatus.Running,
        } as GameInfo,
    });
}

/** The handlers coalesce writes into one flush per animation frame. */
function nextFrame() {
    return new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
    );
}

describe("socket:batch (moderator rollback)", () => {
    beforeEach(() => {
        useTimeTravelStore.setState({ active: false });
    });

    afterEach(() => {
        usePlaceStore.setState({ image: null });
        useInfoStore.setState({ info: null });
        useTimeTravelStore.setState({ active: false });
    });

    it("paints every reverted pixel at its own coordinate", async () => {
        const image = fakeImage(100, 50);
        install(image);

        // Both edges included, since an off-by-one only shows up there.
        bus.emit("socket:batch", {
            pixels: [
                { x: 5, y: 0, color: 0xff0000 },
                { x: 0, y: 1, color: 0x00ff00 },
                { x: 99, y: 49, color: 0x0000ff },
            ],
        });

        expect(image.setPixelPending).toHaveBeenCalledTimes(3);

        const calls = image.setPixelPending.mock.calls as unknown as [
            Point,
            AppColor,
        ][];

        const points = calls.map(([point]) => [point.x, point.y]);
        expect(points).toEqual([
            [5, 0],
            [0, 1],
            [99, 49],
        ]);

        const colors = calls.map(([, color]) => color.toNumber());
        expect(colors).toEqual([0xff0000, 0x00ff00, 0x0000ff]);
    });

    it("repaints once for the whole batch rather than once per pixel", async () => {
        const image = fakeImage(100, 50);
        install(image);

        bus.emit("socket:batch", {
            pixels: Array.from({ length: 500 }, (_, index) => ({
                x: index % 100,
                y: Math.floor(index / 100),
                color: 0x000000,
            })),
        });

        expect(image.flushPending).not.toHaveBeenCalled();

        await nextFrame();

        expect(image.setPixelPending).toHaveBeenCalledTimes(500);
        expect(image.flushPending).toHaveBeenCalledTimes(1);
    });

    it("drops the batch while the canvas is showing a past moment", async () => {
        const image = fakeImage(100, 50);
        install(image);
        useTimeTravelStore.setState({ active: true });

        bus.emit("socket:batch", { pixels: [{ x: 5, y: 0, color: 0xff0000 }] });

        await nextFrame();

        // Painting into the history frame on screen would mix the present into
        // the past; leaving time travel refetches the live snapshot instead.
        expect(image.setPixelPending).not.toHaveBeenCalled();
        expect(image.flushPending).not.toHaveBeenCalled();
    });

    it("drops the batch when the image has not caught up to a resized canvas", async () => {
        const image = fakeImage(100, 50);
        // The server already announced 200 wide; the new snapshot is in flight.
        install(image, new Point(200, 50));

        bus.emit("socket:batch", { pixels: [{ x: 5, y: 0, color: 0xff0000 }] });

        await nextFrame();

        // The image is still the old one, so this would be drawn at an offset
        // into a canvas that is no longer the canvas the server is describing.
        expect(image.setPixelPending).not.toHaveBeenCalled();
    });

    /* The whole reason the canvas' corner is on the wire. A season expanded
     * left or up has artwork at negative coordinates, and the image still
     * starts at its own (0, 0) - so a pixel at (-4, -4) on a canvas cornered
     * there is the top-left pixel of the image. */
    it("draws against the canvas' corner, not against the origin", async () => {
        const image = fakeImage(100, 50);
        install(image, image.size, { x: -4, y: -4 });

        bus.emit("socket:batch", {
            pixels: [
                { x: -4, y: -4, color: 0xff0000 },
                { x: 0, y: 0, color: 0x00ff00 },
            ],
        });

        const calls = image.setPixelPending.mock.calls as unknown as [
            Point,
            AppColor,
        ][];

        expect(calls.map(([point]) => [point.x, point.y])).toEqual([
            [0, 0],
            [4, 4],
        ]);
    });

    it("is a no-op with no image loaded yet", () => {
        usePlaceStore.setState({ image: null });

        expect(() =>
            bus.emit("socket:batch", {
                pixels: [{ x: 5, y: 0, color: 0xff0000 }],
            }),
        ).not.toThrow();
    });
});

describe("socket:fill", () => {
    afterEach(() => {
        usePlaceStore.setState({ image: null });
        useInfoStore.setState({ info: null });
    });

    /* The server paints `x < endX`; `fillRect` takes an inclusive corner.
     * Passed through raw, every client painted a column and a row more than
     * the server had. */
    it("reads the wire's end as exclusive", () => {
        const image = fakeImage(100, 50);
        install(image, image.size, { x: -4, y: -4 });

        bus.emit("socket:fill", {
            startX: -4,
            startY: -4,
            endX: 6,
            endY: 6,
            color: 0xff0000,
        });

        const [start, end] = image.fillRect.mock.calls[0] as unknown as [
            Point,
            Point,
        ];
        expect([start.x, start.y]).toEqual([0, 0]);
        // (6 - 1) - (-4): the last pixel painted, as an image position.
        expect([end.x, end.y]).toEqual([9, 9]);
    });
});

describe("a resync in flight", () => {
    afterEach(() => {
        usePlaceStore.setState({ image: null });
        useInfoStore.setState({ info: null });
    });

    /* Held back, not dropped: the snapshot the resync brings back is the
     * server's last render, and a pixel published after it was in neither. */
    it("replays the writes it held back once the new image lands", async () => {
        const before = fakeImage(100, 50);
        const after = fakeImage(200, 50);
        install(before);

        let land!: () => void;
        usePlaceStore.setState({
            fetchImage: vi.fn(
                () =>
                    new Promise<boolean>((resolve) => {
                        land = () => {
                            usePlaceStore.setState({
                                image: after as unknown as AppImage,
                            });
                            resolve(true);
                        };
                    }),
            ),
        });

        bus.emit("socket:state", {
            canvas: { width: 200, height: 50, minX: 0, minY: 0 },
            status: GameStatus.Running,
            serverNow: 1_000,
        });
        bus.emit("socket:pixel", { x: 150, y: 3, color: 0x00ff00 });

        expect(before.setPixelPending).not.toHaveBeenCalled();

        land();
        await vi.waitFor(() =>
            expect(after.setPixelPending).toHaveBeenCalledTimes(1),
        );

        const [point] = after.setPixelPending.mock.calls[0] as unknown as [
            Point,
        ];
        expect([point.x, point.y]).toEqual([150, 3]);
    });
});

describe("socket:user", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        useCooldownStore.setState({
            progress: 0,
            reqId: 0,
            until: 0,
            lastFrameAt: 0,
        });
        useProfileStore.setState({
            user: { banned: null } as ProfileInfo,
        });
    });

    afterEach(() => vi.useRealTimers());

    it("starts the countdown a reconnecting client is still owed", () => {
        const now = Date.now();

        bus.emit("socket:user", {
            cooldownUntil: BigInt(now + 3000),
            serverNow: BigInt(now),
        });

        expect(useCooldownStore.getState().hasCooldown()).toBe(true);
        expect(useCooldownStore.getState().until).toBe(now + 3000);
    });

    /* The deadline is in the server's clock, so it is only meaningful next to
     * the timestamp it arrived with - a few seconds of skew either way is
     * ordinary, and taking it as an instant would invent or erase a wait. */
    it("reads the connect deadline relative to the server's clock", () => {
        const now = Date.now();
        const serverNow = now + 5_000;

        bus.emit("socket:user", {
            cooldownUntil: BigInt(serverNow + 500),
            serverNow: BigInt(serverNow),
        });

        expect(useCooldownStore.getState().until).toBe(now + 500);
    });

    /* Not authoritative: it describes what the server knew at connect time,
     * which may predate a placement this tab has already made. */
    it("does not let the connect deadline shorten a running countdown", () => {
        const now = Date.now();
        useCooldownStore.getState().sync(now + 3000);

        bus.emit("socket:user", {
            cooldownUntil: BigInt(now + 500),
            serverNow: BigInt(now),
        });

        expect(useCooldownStore.getState().until).toBe(now + 3000);
    });

    it("leaves a ban alone when the payload only carries a cooldown", () => {
        useProfileStore.setState({
            user: { banned: "123" } as ProfileInfo,
        });

        bus.emit("socket:user", {
            cooldownUntil: BigInt(Date.now() + 1000),
            serverNow: BigInt(Date.now()),
        });

        expect(useProfileStore.getState().user?.banned).toBe("123");
    });

    /* Zero is how BanService's sweep announces an expiry. It has to clear the
     * ban and not become the string "0", which `isBanned()` reads as truthy -
     * that left the player banned in the UI for the rest of the session. */
    it("clears the ban when the server reports it expired", () => {
        useProfileStore.setState({
            user: { banned: "123" } as ProfileInfo,
        });

        bus.emit("socket:user", { banned: 0n });

        expect(useProfileStore.getState().user?.banned).toBeNull();
        expect(useProfileStore.getState().isBanned()).toBe(false);
    });

    it("records a ban the server reports", () => {
        bus.emit("socket:user", { banned: 456n });

        expect(useProfileStore.getState().user?.banned).toBe("456");
        expect(useProfileStore.getState().isBanned()).toBe(true);
    });

    /* An admin's role change is announced on this account's own socket - see
     * the backend's notifyRoleChange - so the cooldown-bypass permission the
     * rest of the store derives from `user.role` updates without waiting for
     * the reconnect that message also triggers. */
    it("updates the role the server reports", () => {
        useProfileStore.setState({
            user: { role: UserRole.User } as ProfileInfo,
        });

        bus.emit("socket:user", { role: UserRole.Moderator });

        expect(useProfileStore.getState().user?.role).toBe(
            UserRole.Moderator,
        );
        expect(useProfileStore.getState().isModerator()).toBe(true);
    });

    it("leaves the role alone when the payload doesn't mention one", () => {
        useProfileStore.setState({
            user: { role: UserRole.Moderator } as ProfileInfo,
        });

        bus.emit("socket:user", {
            cooldownUntil: BigInt(Date.now() + 1000),
            serverNow: BigInt(Date.now()),
        });

        expect(useProfileStore.getState().user?.role).toBe(
            UserRole.Moderator,
        );
    });
});
