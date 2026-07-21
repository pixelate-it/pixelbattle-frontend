import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

interface NoticeState {
    opened: boolean;
    setOpened: (opened: boolean) => void;
}

export const useNoticeStore = create<NoticeState>()(
    persist(
        (set) => ({
            // Open by default so first-time visitors actually see it;
            // once a user collapses it, that choice is remembered.
            opened: true,
            setOpened: (opened) => set({ opened })
        }),
        {
            name: "notice",
            version: 0,
            storage: createJSONStorage(() => localStorage)
        }
    )
);
