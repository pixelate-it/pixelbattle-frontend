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
    private static refreshSubscribers: (() => void)[] = [];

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
        until?: Date
    ): Promise<ApiResponse> {
        return AppFetch.post("/bans", { id, reason, until }, true);
    }

    public static unbanUser(id: string): Promise<ApiResponse> {
        return AppFetch.delete(`/bans/${id}`);
    }

    public static refreshToken(): Promise<unknown> {
        return AppFetch.baseFetch({
            url: "/auth/refresh",
            method: "POST",
            withCredentials: true
        });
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
        const isRefreshRequest = options.url.includes("/auth/refresh");
        const response = await AppFetch.baseFetch(options);

        if (isRefreshRequest && !response.ok) {
            this.isRefreshing = false;
            this.refreshSubscribers = [];

            useProfileStore.setState({ user: null });

            throw new Error("Session expired");
        }

        if (response.status === 401 && !isRefreshRequest) {
            if (this.isRefreshing) {
                return new Promise<T>((resolve, reject) => {
                    this.refreshSubscribers.push(async () => {
                        try {
                            const result = await AppFetch.fetch<T>(options);
                            resolve(result);
                        } catch (e) {
                            reject(e);
                        }
                    });
                });
            }

            this.isRefreshing = true;

            try {
                const refreshResponse =
                    (await AppFetch.refreshToken()) as Response;

                if (!refreshResponse.ok) {
                    if (refreshResponse.status === 401) {
                        useProfileStore.setState({ user: null });
                    }

                    throw new Error("Refresh failed");
                }

                this.isRefreshing = false;

                this.onTokenRefreshed();

                return await AppFetch.fetch<T>(options);
            } catch (error) {
                this.isRefreshing = false;
                this.refreshSubscribers = [];

                throw error;
            }
        }

        const text = await response.text();
        if (!text) return {} as T;

        try {
            const data = JSON.parse(text);
            return AppFetch.checkForErrors<T>(data);
        } catch (e) {
            if (response.ok) return {} as T;
            throw { error: true, reason: "InvalidServerResponse" };
        }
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
            headers: options.method === "GET" ? undefined : headers,
            body: isPostOrPut ? JSON.stringify(options.body ?? {}) : undefined,
            credentials: options.withCredentials ? "include" : "omit"
        });
    }

    private static onTokenRefreshed() {
        this.refreshSubscribers.forEach((callback) => callback());
        this.refreshSubscribers = [];
    }

    private static checkForErrors<T extends object | ApiErrorResponse>(
        res: T | ApiErrorResponse
    ): T {
        if ("error" in res && res.error) {
            AppFetch.processError(res as ApiErrorResponse);

            throw res;
        }

        return res as T;
    }

    private static processError(error: ApiErrorResponse) {
        let notification = ServerNotificationMap[error.reason];

        if (!notification) {
            notification = {
                title: "Неизвестная ошибка (С)",
                message: error.reason
            };
        }

        useNotificationsStore
            .getState()
            .addNotification({ ...notification, type: "error" });
    }
}
