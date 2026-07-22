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
bus.on("socket:pixel", ({ id, color }) => {
    const place = usePlaceStore.getState();

    if (place.image) {
        const sizex = place.image.size.x;
        place.image.setPixel(
            new Point(id % sizex, (id / sizex) | 0),
            new AppColor(color)
        );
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
