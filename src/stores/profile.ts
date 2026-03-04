import { create } from "zustand";
import { type ApiErrorResponse, type ProfileInfo, UserRole } from "@interfaces";
import { AppFetch } from "@classes";

export interface ProfileState {
    user: ProfileInfo | null;

    isInitialized: boolean;
    isAuthenticated: () => boolean;
    isBanned: () => boolean;
    isStaff: () => boolean;
    isModerator: () => boolean;

    fetch: () => Promise<void> | undefined;
    logout: () => Promise<unknown>;
    updateUser: (user: Partial<ProfileInfo>) => void;
}

export const useProfileStore = create<ProfileState>()((set, get) => ({
    user: null,
    isInitialized: false,
    isAuthenticated: () => {
        return !!get().user;
    },
    isBanned: () => {
        return !!get().user?.banned || false;
    },
    isStaff: () => {
        const role = get().user?.role || UserRole.User;
        return role >= UserRole.Moderator;
    },
    isModerator: () => {
        const role = get().user?.role || UserRole.User;
        return role >= UserRole.Moderator;
    },
    fetch: async () => {
        //const { profile } = get();
        //if (!profile) return;

        try {
            const user = await AppFetch.profile();
            set({ user, isInitialized: true });
        } catch (error: ApiErrorResponse | any) {
            set({ isInitialized: true });
            if (error.reason?.includes("NotAuthorized")) {
                get().logout();
            }
        }
    },
    logout: async () => {
        try {
            await AppFetch.logout();
        } finally {
            set({ user: null });
        }
    },
    updateUser: (userUpdates: Partial<ProfileInfo>) => {
        set((state) => ({
            user: state.user ? { ...state.user, ...userUpdates } : null
        }));
    }
}));

if (typeof window !== "undefined") {
    const profile = useProfileStore.getState();

    profile.fetch();
}
