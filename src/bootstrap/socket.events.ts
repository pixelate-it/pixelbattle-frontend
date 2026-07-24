import { bus } from "@utils/events";
import {
    useInfoStore,
    usePlaceStore,
    useProfileStore,
    useWebsocketStore
} from "@stores";
import { AppColor } from "@classes";
import { Point } from "pixi.js";

bus.on("socket:status", (status) => useWebsocketStore.setState({ status }));
bus.on("socket:error", (error) => useWebsocketStore.setState({ error }));
bus.on("socket:reconnect_attempt", (attempts) =>
    useWebsocketStore.setState({ attempts })
);
bus.on("socket:metrics", (metrics) => useWebsocketStore.setState(metrics));
bus.on("socket:state", (state) =>
    useInfoStore.setState((prev) => {
        if (!prev.info) return prev;

        return {
            info: {
                ...useInfoStore.getState().info!,
                ...(state.name !== undefined && {
                    name: state.name
                }),
                ...(state.cooldown !== undefined && {
                    cooldown: state.cooldown
                }),
                ...(state.ended !== undefined && {
                    ended: state.ended
                }),
                ...(state.online !== undefined && {
                    online: state.online
                })
            }
        };
    })
);
bus.on("socket:user", (state) =>
    useProfileStore.setState((prev) => {
        if (!prev.user) return prev;

        return {
            user: {
                ...useProfileStore.getState().user!,
                banned:
                    typeof state.banned === "bigint"
                        ? state.banned.toString()
                        : null
            }
        };
    })
);
// Incoming pixels can arrive in bursts (e.g. a moderator fill replayed
// pixel-by-pixel, or a busy canvas region), each of which would otherwise
// trigger its own putImageData + texture upload. Buffer them into the
// shared ImageData via setPixelPending() and coalesce the repaint into a
// single flush per animation frame - rAF (rather than a fixed-interval
// throttle) keeps this aligned to actual paint timing and is automatically
// throttled by the browser when the tab is backgrounded.
//
// The image to flush is re-read from the store when the rAF actually fires
// rather than captured at schedule time - usePlaceStore's image can be
// swapped out from under a pending flush (see place.ts's "place:reload"),
// and flushing a stale reference would strand the new image's pending
// pixels undrawn until another one happened to arrive.
let pixelFlushScheduled = false;

function schedulePixelFlush() {
    if (pixelFlushScheduled) return;
    pixelFlushScheduled = true;

    requestAnimationFrame(() => {
        pixelFlushScheduled = false;
        usePlaceStore.getState().image?.flushPending();
    });
}

bus.on("socket:pixel", ({ id, color }) => {
    const place = usePlaceStore.getState();

    if (place.image) {
        const sizex = place.image.size.x;
        place.image.setPixelPending(
            new Point(id % sizex, (id / sizex) | 0),
            new AppColor(color)
        );
        schedulePixelFlush();
    }
});
bus.on("socket:fill", ({ startX, startY, endX, endY, color }) => {
    const place = usePlaceStore.getState();

    if (place.image) {
        place.image.fillRect(
            new Point(startX, startY),
            new Point(endX, endY),
            new AppColor(color)
        );
    }
});
