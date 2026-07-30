import { describe, it, expect, beforeEach, vi } from "vitest";
import { useNotificationsStore } from "@stores";
import { bus } from "@utils/events";
import { config } from "@config";

// preact-iso pulls in browser globals the handlers only touch on navigation,
// and ProfileView drags in the whole component tree - neither is needed to
// exercise the notification handler.
vi.mock("@components", () => ({ ProfileView: () => null }));

// Registers the handlers under test on the bus (side-effect-only module).
import "./ui.events";

describe("ui:notify", () => {
    beforeEach(() => {
        useNotificationsStore.getState().clearAll();
    });

    it("raises the notification with the store's default lifetime", () => {
        bus.emit("ui:notify", {
            title: "Заголовок",
            message: "Сообщение",
            type: "error",
        });

        const [notification] = useNotificationsStore.getState().notifications;

        expect(notification).toMatchObject({
            title: "Заголовок",
            message: "Сообщение",
            type: "error",
            duration: config.time.notificationRemoved,
        });
    });

    it("passes an explicit lifetime through, so a notice can be made permanent", () => {
        // A dead connection (a session taken over by another tab) has nothing
        // coming to replace the toast, so it has to survive until dismissed -
        // dropping the duration here is what used to make it fade into
        // nothing.
        bus.emit("ui:notify", {
            title: "Игра открыта в другой вкладке",
            message: "Обновите страницу",
            type: "error",
            duration: 0,
        });

        expect(useNotificationsStore.getState().notifications[0].duration).toBe(
            0,
        );
    });
});
