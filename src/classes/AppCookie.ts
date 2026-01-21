import cookie from "js-cookie";
import { config } from "@config";

interface CookieMap {
    next_id: string;
    next_token: string;
}

export class AppCookie {
    private static get url(): string | undefined {
        if (import.meta.env.DEV) return undefined;

        const hostnameParts = config.url.api.hostname.split(".");
        return hostnameParts.length > 2
            ? `.${hostnameParts.slice(-2).join(".")}`
            : undefined;
    }

    public static get<K extends keyof CookieMap>(
        key: K
    ): CookieMap[K] | undefined {
        return cookie.get(key);
    }

    public static set<K extends keyof CookieMap>(
        key: K,
        value: CookieMap[K]
    ): void {
        cookie.set(key, value);
    }

    public static remove<K extends keyof CookieMap>(key: K): void {
        cookie.remove(key, { domain: this.url });
    }

    public static clear() {
        Object.keys(cookie.get()).forEach((key) =>
            cookie.remove(key, { domain: this.url })
        );
    }
}
