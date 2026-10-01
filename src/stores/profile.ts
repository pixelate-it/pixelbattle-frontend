import { create } from "zustand";
import { type ErrorResponse, type ProfileInfo, UserRole } from "@interfaces";
import { AppFetch } from "@classes/AppFetch";

export interface ProfileState {
    user: ProfileInfo | null;

    isInitialized: boolean;
    isAuthenticated: () => boolean;
    isBanned: () => boolean;
    isStaff: () => boolean;
    isModerator: () => boolean;

    fetch: () => Promise<void> | undefined;
    /**
     * Applies a membership change locally, without waiting for a refetch.
     *
     * Joining, leaving, founding and disbanding all know the answer the moment
     * the request succeeds, and every tag chip in the app reads it from here -
     * the sidebar footer, the profile, the standings highlight. Waiting on a
     * round trip to `GET /users/me` before any of them moved made a click that
     * had already succeeded look like it had not.
     *
     * Still followed by a refetch, unawaited: this is the optimistic copy and
     * the server stays the truth.
     */
    setTag: (tag: ProfileInfo["tag"]) => void;
    logout: () => Promise<unknown>;
}

/** Bumped per fetch() (and by logout()); a response for an older one is dropped. */
let profileFetchSeq = 0;

export const useProfileStore = create<ProfileState>()((set, get) => ({
    user: null,
    isInitialized: false,
    isAuthenticated: () => {
        return !!get().user;
    },
    isBanned: () => {
        return !!(get().user?.banned ?? false);
    },
    isStaff: () => {
        const role = get().user?.role ?? UserRole.User;
        return role >= UserRole.Academy;
    },
    isModerator: () => {
        const role = get().user?.role ?? UserRole.User;
        return role >= UserRole.Moderator;
    },
    fetch: async () => {
        /* Latest request wins, not latest response. A refresh after a tag
         * mutation can overtake the bootstrap fetch still in flight, and the
         * older body landing second put back `tag: null` over the tag the
         * player had just made. Not dedupeInflight: a refresh asked for
         * because something changed must not be answered by a request sent
         * before it did. */
        const seq = ++profileFetchSeq;

        try {
            const user = await AppFetch.profile();
            if (seq !== profileFetchSeq) return;
            set({ user, isInitialized: true });
        } catch (error: ErrorResponse | unknown) {
            if (seq !== profileFetchSeq) return;
            set({ isInitialized: true });
        }
    },
    setTag: (tag) =>
        set((state) => (state.user ? { user: { ...state.user, tag } } : state)),
    logout: async () => {
        try {
            await AppFetch.logout();
        } finally {
            // A profile fetch still out would otherwise sign the user back in.
            profileFetchSeq++;
            set({ user: null });
        }
    },
}));
