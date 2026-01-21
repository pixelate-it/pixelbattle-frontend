import { useEffect } from "preact/hooks";
import { config } from "@config";

export function Login() {
    useEffect(() => {
        window.location.replace(
            new URL("/login/discord", config.url.api)
        );
    });

    return null;
}
