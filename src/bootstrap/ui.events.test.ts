import { describe, it, expect, beforeEach, vi } from "vitest";
import { Point } from "@classes/Point";
import { useNotificationsStore } from "@stores";
import { bus } from "@utils/events";
import { config } from "@config";
import { AppFetch } from "@classes";
import { ClientNotificationMap } from "@utils/notificationMap";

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
            title: "notifications.the_game_is_open_in_another_tab",
            message: "Обновите страницу",
            type: "error",
            duration: 0,
        });

        expect(useNotificationsStore.getState().notifications[0].duration).toBe(
            0,
        );
    });

    /* The handler used to destructure only {message, title, type, duration},
       so vars and action - both present on real emits like RateLimited's
       templated duration and DuplicateSession's reload button - were silently
       dropped between the bus and the store. */
    it("passes vars and action through, not just the four original fields", () => {
        const onClick = vi.fn();

        bus.emit("ui:notify", {
            title: "notifications.temporarily_blocked",
            message: "notifications.the_connection_will_come_back_in_duration",
            type: "error",
            vars: { duration: "5 минут" },
            action: { label: "notifications.reload_the_page", onClick },
        });

        const [notification] = useNotificationsStore.getState().notifications;

        expect(notification.vars).toEqual({ duration: "5 минут" });
        expect(notification.action?.label).toBe(
            "notifications.reload_the_page",
        );
        expect(notification.action?.onClick).toBe(onClick);
    });

    it("carries DuplicateSession's reload action through unchanged", () => {
        bus.emit("ui:notify", {
            ...ClientNotificationMap.DuplicateSession,
            type: "error",
            duration: 0,
        });

        const [notification] = useNotificationsStore.getState().notifications;

        expect(notification.action).toBe(
            ClientNotificationMap.DuplicateSession.action,
        );
    });
});

describe("ui:profile_pick", () => {
    beforeEach(() => {
        useNotificationsStore.getState().clearAll();
        vi.restoreAllMocks();
    });

    /* A network failure never reaches AppFetch.processError's own toast
     * (that only runs once a response has arrived), so without a catch here
     * a failed lookup left the click looking like it had done nothing at all
     * - and the listener's own promise went unhandled, since mitt does not
     * await what a listener returns. */
    it("raises a notice instead of leaving an unhandled rejection when the lookup fails", async () => {
        vi.spyOn(AppFetch, "getPixel").mockRejectedValue(
            new TypeError("Failed to fetch"),
        );

        bus.emit("ui:profile_pick", new Point(1, 1));
        await new Promise((resolve) => setTimeout(resolve, 0));

        const [notification] = useNotificationsStore.getState().notifications;
        expect(notification).toMatchObject({
            title: ClientNotificationMap.ProfilePickFailed.title,
            type: "error",
        });
    });
});
