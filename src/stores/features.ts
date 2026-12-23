import { create } from "zustand";
import { AppFetch } from "@classes/AppFetch";
import { UserRole, type Feature } from "@interfaces";
import { dedupeInflight } from "@utils";

export interface FeaturesStore {
    /** Only legacy login providers default to available while the server is unknown. */
    features: ReadonlySet<string> | null;

    fetch: () => Promise<void>;
    has: (feature: Feature) => boolean;
    disableFlagged: () => void;
}

/* One request for the whole page - bootstrap and the login page both ask. */
const featuresInflight = dedupeInflight<void>();

export const useFeaturesStore = create<FeaturesStore>((set, get) => ({
    features: null,

    fetch: () => {
        if (get().features) return Promise.resolve();

        return featuresInflight(async () => {
            const features = await AppFetch.features();
            if (features) set({ features: new Set(features) });
        });
    },

    has: (feature) =>
        get().features?.has(feature) ?? feature.startsWith("auth."),
    disableFlagged: () =>
        set(({ features }) => {
            if (!features?.has("moderation.flagged")) return {};
            const next = new Set(features);
            next.delete("moderation.flagged");
            return { features: next };
        }),
}));

export function canOpenAdmin(role: UserRole | undefined, flagged: boolean) {
    return (
        role !== undefined &&
        (role >= UserRole.Admin || (role >= UserRole.Academy && flagged))
    );
}

/** Tried in this order; Discord first, since it is the community's home. */
const PROVIDERS = ["discord", "google", "twitch", "github"] as const;

/**
 * The provider to send a player to: the first one this backend configured.
 *
 * Unknown deployments retain the legacy fallback through the feature store.
 */
export function loginProvider(
    has: (feature: Feature) => boolean,
): (typeof PROVIDERS)[number] | null {
    return PROVIDERS.find((provider) => has(`auth.${provider}`)) ?? null;
}
