import { create } from "zustand";
import { type ApiErrorResponse, type ProfileInfo, UserRole } from "@interfaces";
import { AppFetch, AppCookie } from "@classes";

export interface ProfileState {
    user: ProfileInfo | null;
    profile: { token: string; id: string } | null;

    isAuthenticated: () => boolean;
    isBanned: () => boolean;
    isStaff: () => boolean;
    isModerator: () => boolean;

    load: () => void;
    fetch: () => Promise<void> | undefined;
    login: (token: string, id: string) => void;
    logout: () => void;
    updateUser: (user: Partial<ProfileInfo>) => void;
}

export const useProfileStore = create<ProfileState>()((set, get) => ({
    user: null,
    profile: null,
    isAuthenticated: () => {
        return !!get().profile;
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
    load: () => {
        const token = AppCookie.get("next_token");
        const id = AppCookie.get("next_id");

        if (token && id) {
            set({ profile: { token, id } });
        }
    },
    fetch: async () => {
        const { profile } = get();
        if (!profile) return;

        try {
            const user = await AppFetch.profile();
            set({ user });
        } catch (error: ApiErrorResponse | any) {
            if (error.reason?.includes("NotAuthorized")) {
                get().logout();
            }
        }
    },
    login: (token: string, id: string) => {
        set({ profile: { token, id } });
        get().fetch();
    },
    logout: () => {
        set({ user: null, profile: null });
        AppCookie.clear();
    },
    updateUser: (userUpdates: Partial<ProfileInfo>) => {
        set((state) => ({
            user: state.user ? { ...state.user, ...userUpdates } : null
        }));
    }
}));

if (typeof window !== "undefined") {
    const profile = useProfileStore.getState();

    profile.load();

    if (profile.isAuthenticated()) {
        profile.fetch();
    }
}
