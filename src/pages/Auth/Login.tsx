import { useEffect } from "preact/hooks";
import { config } from "@config";
import { loginProvider, useFeaturesStore } from "@stores";

export function Login() {
    useEffect(() => {
        const features = useFeaturesStore.getState();

        void features.fetch().then(() => {
            const provider = loginProvider(useFeaturesStore.getState().has);

            if (!provider) {
                window.location.replace("/");
                return;
            }
            window.location.replace(
                new URL(`/auth/login/${provider}`, config.url.api),
            );
        });
    }, []);

    return null;
}
