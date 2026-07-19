import { h } from "preact";
import { useNotificationsStore, useModalStore } from "@stores";
import { bus } from "@utils/events";
import { AppFetch } from "@classes";
import { ProfileView } from "@components";
import { type ProfileInfo } from "@interfaces";

bus.on("ui:notify", ({ message, title, type }) => {
    useNotificationsStore.getState().addNotification({ message, title, type });
});

bus.on("ui:profile_pick", (point) => {
    useModalStore.getState().open(
        "Профиль",
        h(ProfileView, {
            profile: new Promise<ProfileInfo | null>(async (resolve) => {
                const pixel = await AppFetch.getPixel(point);
                if (!pixel.author) return resolve(null);

                const profile = await AppFetch.userProfile(pixel.author.id);
                if (!profile) return resolve(null);

                resolve(profile);
            })
        })
    );
});
