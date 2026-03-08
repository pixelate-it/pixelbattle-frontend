import { bus } from "@utils/events";
import { usePlaceStore, useWebsocketStore } from "@stores";
import { AppColor } from "@classes";
import { Point } from "pixi.js";

bus.on("socket:status", (status) => useWebsocketStore.setState({ status }));
bus.on("socket:error", (error) => useWebsocketStore.setState({ error }));
bus.on("socket:reconnect_attempt", (attempts) =>
    useWebsocketStore.setState({ attempts })
);
bus.on("socket:metrics", (metrics) => useWebsocketStore.setState(metrics));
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
