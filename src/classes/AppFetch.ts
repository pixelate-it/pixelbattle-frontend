import type { Point } from "pixi.js";
import type {
    ApiErrorResponse,
    ApiInfo,
    ApiResponse,
    ApiTags,
    PixelInfo,
    ProfileInfo
} from "@interfaces";
import { useNotificationsStore, useProfileStore } from "@stores";
import { ServerNotificationMap } from "@utils";
import { config } from "@config";

export class AppFetch {
    private static isRefreshing = false;
    private static refreshSubscribers: ((error?: Error) => void)[] = [];

    public static pixels() {
        return new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            let url = new URL("/pixels.png", config.url.api);

            if (history.state?.skipPreload) {
                url.searchParams.append("z", "");

                history.replaceState(
                    {
                        ...history.state,
                        skipPreload: false
                    },
                    ""
                );
            }

            img.src = url.href;
            img.crossOrigin = "anonymous";

            img.onload = () => resolve(img);
            img.onerror = (e) => reject(e);
        });
    }

    public static info(): Promise<ApiInfo> {
        return AppFetch.get("/game");
    }

    public static profile(): Promise<ProfileInfo> {
        return AppFetch.get<ProfileInfo>(`/users/me`, true);
    }

    public static userProfile(id: string): Promise<ProfileInfo> {
        return AppFetch.get<ProfileInfo>(`/users/by-id/${id}`, true);
    }

    public static tag(id: string): Promise<ProfileInfo> {
        return AppFetch.get<ProfileInfo>(`/tags/by-id/${id}`, true);
    }

    public static getPixel(coordinates: Point): Promise<PixelInfo> {
        return AppFetch.get<PixelInfo>(
            `/pixels?x=${coordinates.x}&y=${coordinates.y}`
        );
    }

    public static tags(): Promise<ApiTags> {
        return AppFetch.get(`/pixels/tag`);
    }

    public static changeTag(tag: string): Promise<ApiResponse> {
        return AppFetch.post(
            `/users/${useProfileStore.getState().user?.id}/tag`,
            { tag },
            true
        );
    }

    public static banUser(
        id: string,
        reason: string,
        until?: number
    ): Promise<ApiResponse> {
        return AppFetch.post("/bans", { id, reason, until }, true);
    }

    public static unbanUser(id: string): Promise<ApiResponse> {
        return AppFetch.delete(`/bans/${id}`);
    }

    public static async refreshToken(): Promise<void> {
        const response = await AppFetch.baseFetch({
            url: "/auth/refresh",
            method: "POST",
            withCredentials: true
        });

        if (!response.ok) {
            useProfileStore.setState({ user: null });

            throw new Error("Session expired");
        }
    }

    public static logout(): Promise<unknown> {
        return AppFetch.post("/auth/logout", {}, true);
    }

    private static delete = <T extends object>(url: string) =>
        AppFetch.fetch<T>({ url, method: "DELETE", withCredentials: true });

    private static post = <T extends object>(
        url: string,
        body: unknown,
        withCredentials = false
    ) => AppFetch.fetch<T>({ url, method: "POST", withCredentials, body });

    private static get = <T extends object>(
        url: string,
        withCredentials = false
    ) => AppFetch.fetch<T>({ url, method: "GET", withCredentials });

    private static async fetch<T extends object>(options: {
        url: string;
        method: "POST" | "PUT" | "GET" | "DELETE";
        withCredentials: boolean;
        body?: unknown;
    }): Promise<T> {
        const response = await AppFetch.baseFetch(options);

        if (response.status === 401) {
            if (this.isRefreshing) {
                return new Promise<T>((resolve, reject) => {
                    this.refreshSubscribers.push(async (error?) => {
                        if (error) return reject(error);
                        try {
                            resolve(await AppFetch.fetch<T>(options));
                        } catch (e) {
                            reject(e);
                        }
                    });
                });
            }

            this.isRefreshing = true;

            try {
                await AppFetch.refreshToken();
                this.isRefreshing = false;
                this.onTokenRefreshed();

                return await AppFetch.fetch<T>(options);
            } catch (error) {
                this.isRefreshing = false;
                this.onRefreshFailed(error as Error);

                throw error;
            }
        }

        const text = await response.text();
        if (!text) return {} as T;

        const data = JSON.parse(text);

        if (!response.ok) {
            AppFetch.processError(data as ApiErrorResponse);

            throw data;
        }

        return data as T;
    }

    private static onTokenRefreshed() {
        this.refreshSubscribers.forEach((callback) => callback());
        this.refreshSubscribers = [];
    }

    private static onRefreshFailed(error: Error) {
        this.refreshSubscribers.forEach((callback) => callback(error));
        this.refreshSubscribers = [];
    }

    private static baseFetch(options: {
        url: string;
        method: "POST" | "PUT" | "GET" | "DELETE";
        withCredentials: boolean;
        body?: unknown;
    }) {
        const isPostOrPut =
            options.method === "POST" || options.method === "PUT";
        const headers: HeadersInit = {
            "Content-Type": "application/json"
        };

        return fetch(new URL(options.url, config.url.api), {
            method: options.method,
            headers: isPostOrPut ? headers : undefined,
            body: isPostOrPut ? JSON.stringify(options.body ?? {}) : undefined,
            credentials: options.withCredentials ? "include" : "omit"
        });
    }

    private static processError(error: ApiErrorResponse) {
        let notification = ServerNotificationMap[error.code];

        if (!notification) {
            notification = {
                title: "Неизвестная ошибка (С)",
                message: error.message
            };
        }

        useNotificationsStore
            .getState()
            .addNotification({ ...notification, type: "error" });
    }
}
