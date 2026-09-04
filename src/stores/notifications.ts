import { create } from "zustand";
import { config } from "@config";

export interface NotificationInfo {
    message: string;
    title: string;
    type: "error" | "success";
    id: string;
    /** How long to stay up, in ms. 0 or less means "until dismissed". */
    duration: number;
    /**
     * Substituted into `message`'s `{{placeholders}}` when the card renders.
     *
     * Kept apart from the text rather than spliced into it, so the message
     * stays a translation key: a value baked in here would be a string no
     * dictionary has an entry for, and the card would fall back to the Russian
     * source for everyone reading in another language.
     */
    vars?: Record<string, string | number>;
    /**
     * A single button the card offers besides its own dismiss - "reconnect
     * this tab" on a duplicate-session notice, for instance, where the copy
     * would otherwise just tell the player to reload by hand.
     */
    action?: {
        label: string;
        onClick: () => void;
    };
}

export interface NotificationsState {
    notifications: NotificationInfo[];

    addNotification: (
        notification: Omit<NotificationInfo, "id" | "duration">,
        autoRemove?: number,
    ) => void;
    removeNotification: (id: string) => void;
    clearAll: () => void;
}

/* Beyond this the stack stops being readable and just covers the canvas -
 * older entries are dropped rather than queued. */
const MAX_VISIBLE = 4;

export const useNotificationsStore = create<NotificationsState>((set) => ({
    notifications: [],
    addNotification: (
        notification,
        autoRemove = config.time.notificationRemoved,
    ) => {
        const id = Math.random().toString(36).substring(2, 9);

        set((state) => ({
            notifications: [
                ...state.notifications.slice(-(MAX_VISIBLE - 1)),
                { ...notification, id, duration: autoRemove },
            ],
        }));

        /* The lifetime deliberately lives on the notification rather than in a
         * timer here: the card owns the countdown so it can play its exit
         * animation first, and so hovering/holding it can pause the clock.
         * A timer here would race that and yank the element mid-animation -
         * which is what used to happen, and also why `autoRemove` was silently
         * ignored in favour of a hardcoded delay. */
    },

    removeNotification: (id: string) => {
        set((state) => ({
            notifications: state.notifications.filter((n) => n.id !== id),
        }));
    },

    clearAll: () => {
        set({ notifications: [] });
    },
}));
