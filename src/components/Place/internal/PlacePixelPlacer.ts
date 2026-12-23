import { Point } from "@classes/Point";
import { appWebSocket } from "@classes";
import {
    activeColor,
    useProfileStore,
    useInfoStore,
    usePlaceStore,
    useCooldownStore,
    useTimeTravelStore,
} from "@stores";
import { canvasCorner, fromRender } from "@utils";
import type { AppColor } from "@classes";
import { isOutsideCanvas } from "./canvasBounds";
import { ErrorCode } from "@proto";

export type Reason =
    | "Cooldown"
    | "Not logged"
    | "Game ended"
    | "Banned"
    | "NoConnection"
    | "TimeTravel";

interface PixelTarget {
    setSquare(point: Point, color: AppColor): void;
    revertSquare(point: Point, color: AppColor): void;
}

export function placePixel(
    view: PixelTarget,
    point: Point,
): Reason | undefined {
    const cooldownStore = useCooldownStore.getState();
    const profileStore = useProfileStore.getState();
    const infoStore = useInfoStore.getState();
    const placeStore = usePlaceStore.getState();

    const image = placeStore.image;
    const info = infoStore.info;

    if (cooldownStore.hasCooldown()) {
        return "Cooldown";
    }

    if (!profileStore.isAuthenticated()) {
        return "Not logged";
    }

    /* The past is for looking at.
     *
     * The canvas on screen while the scrubber is open is a rendering of a
     * moment that has been and gone, and placing into it does not place there:
     * the pixel goes to the live canvas, at coordinates that named something
     * else at the time, while the preview draws it onto the historical image
     * where it will vanish on the next seek. A player who scrubbed back, walked
     * away and came back to their screen has no way to tell which canvas they
     * are looking at - and the mistake costs them a cooldown and a pixel
     * somewhere they never looked. */
    if (useTimeTravelStore.getState().active) {
        return "TimeTravel";
    }

    if (!info || !image) return;

    /* Nothing downstream survives a coordinate that is not a real number: the
     * canvas write poisons its dirty rectangle and stops repainting, and the
     * coordinate sent to the server is not a pixel anyone pointed at. It
     * reaches here from a pointer position that has gone NaN, which is rare
     * and not the player's doing either way. */
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;

    if (isOutsideCanvas(point, image.size)) return;

    /* The canvas was resized and the image on screen is still the old one:
     * `info.canvas` already names the new window, so its corner would turn
     * this click into a coordinate the player was not pointing at - grown
     * left by 50, a click on x = 3 was sent as x = -47 and charged a full
     * cooldown for it. The resync takes seconds; ignored like a click off the
     * canvas until the new image is up. */
    if (
        info.canvas &&
        (image.size.x !== info.canvas.width ||
            image.size.y !== info.canvas.height)
    )
        return;

    if (!infoStore.isRunning()) {
        return "Game ended";
    }

    if (profileStore.isBanned()) {
        return "Banned";
    }

    // Not `closed`: a socket still solving its handshake is open but sends
    // nothing, and a placement there was drawn and charged a cooldown
    // without ever reaching the server.
    if (!appWebSocket.ready) {
        return "NoConnection";
    }

    const color = image.getPixel(point);

    /* Not `paletteStore.selected`: while a season restricts its palette the
       choice lives in the mode layer, and placing the player's own color
       here would send one the server is about to refuse. */
    const placing = activeColor();

    view.setSquare(point, placing);

    appWebSocket
        /* `point` is where the pixel sits in the image; the server is told
         * the pixel's own coordinate. The same conversion the incoming
         * direction does, and the only two places on the socket path that
         * need it. */
        .putPixel(
            fromRender(point, canvasCorner(infoStore.info?.canvas)),
            placing,
        )
        .catch((err) => {
            /* Only onto the image it was placed on. A resize swaps the image
             * while an ack can still be pending, and the same render position
             * on the new one is another pixel - the revert painted a stale
             * colour over it until the next snapshot. The new image already
             * shows the truth, so there is nothing to put back. */
            if (usePlaceStore.getState().image === image)
                view.revertSquare(point, color);

            /* The cooldown this placement started is only worth keeping when
             * the server answered with a cooldown of its own: a cooldown
             * refusal carries the real `until`, which AppWebSocket's
             * onMessage has already applied, and clobbering it here would let
             * the player hammer a server that just said wait.
             *
             * Anything else is a placement that did not happen - no answer at
             * all (a plain Error: ack timeout, dropped connection, socket not
             * ready), or a refusal for another reason (season not running, a
             * color outside the palette, signed out). This used to keep the
             * cooldown for every server refusal, so a pixel the server
             * rejected still cost the player a full cooldown. */
            if (!isCooldownRefusal(err)) {
                useCooldownStore.getState().cancel();
            }
        });
}

/** Whether a rejected placement was refused for being on cooldown. */
function isCooldownRefusal(err: unknown): boolean {
    if (err instanceof Error || typeof err !== "object" || err === null)
        return false;

    const { code, details } = err as {
        code?: number;
        details?: { case?: string };
    };

    return code === ErrorCode.USER_COOLDOWN || details?.case === "cooldown";
}
