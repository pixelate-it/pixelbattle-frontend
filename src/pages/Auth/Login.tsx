import { useEffect } from "preact/hooks";
import { config } from "@config";
import { useFeaturesStore } from "@stores";
import type { Feature } from "@interfaces";

/** Tried in this order; Discord first, since it is the community's home. */
const PROVIDERS = ["discord", "google", "twitch", "github"] as const;

/**
 * The provider to send a player to: the first one this backend configured.
 *
 * Falls back to Discord when none is reported, which is also what an older
 * backend without `GET /features` gets - the page behaved that way before.
 */
export function loginProvider(
    has: (feature: Feature) => boolean,
): (typeof PROVIDERS)[number] {
    return PROVIDERS.find((provider) => has(`auth.${provider}`)) ?? "discord";
}

export function Login() {
    useEffect(() => {
        const features = useFeaturesStore.getState();

        void features.fetch().then(() => {
            const provider = loginProvider(useFeaturesStore.getState().has);

            window.location.replace(
                new URL(`/auth/login/${provider}`, config.url.api),
            );
        });
    }, []);

    return null;
}
