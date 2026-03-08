import { useNotificationsStore } from "@stores";
import { bus } from "@utils/events";

bus.on("ui:notify", ({ message, title, type }) => {
    useNotificationsStore.getState().addNotification({ message, title, type });
});
