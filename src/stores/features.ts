import { create } from "zustand";
import { AppFetch } from "@classes/AppFetch";
import type { Feature } from "@interfaces";
import { dedupeInflight } from "@utils";

export interface FeaturesStore {
    /**
     * What the backend says it has switched on, or null until it has said.
     *
     * Null is "unknown", not "nothing": an older backend has no
     * `GET /features`, and it has every feature this build knows of - so
     * `has()` answers yes until told otherwise, which is exactly how the app
     * behaved before the endpoint existed.
     */
    features: ReadonlySet<string> | null;

    fetch: () => Promise<void>;
    has: (feature: Feature) => boolean;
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

    has: (feature) => get().features?.has(feature) ?? true,
}));
