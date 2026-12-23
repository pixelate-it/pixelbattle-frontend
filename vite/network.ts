function publicUrl(name: string, value: string, originOnly = true) {
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error(`${name} must be an absolute HTTP(S) URL`);
    }
    if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        (originOnly && url.pathname !== "/")
    )
        throw new Error(
            `${name} must be a public HTTP(S) ${originOnly ? "origin without a path" : "base URL"}`,
        );
    return url.href.replace(/\/$/, "");
}

export function networkConfig(env: Record<string, string | undefined>) {
    const port = Number(env.FRONTEND_PORT?.trim() || 9001);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
        throw new Error("FRONTEND_PORT must be an integer from 1 to 65535");
    const backend = publicUrl(
        "VITE_BACKEND",
        env.VITE_BACKEND || "http://localhost:8080",
    );
    const socket = publicUrl(
        "VITE_SOCKET",
        env.VITE_SOCKET ||
            (env.VITE_BACKEND ? backend : "http://localhost:4080"),
    );
    if (backend.startsWith("https:") && !socket.startsWith("https:"))
        throw new Error("VITE_SOCKET must use HTTPS with an HTTPS backend");
    const help = env.VITE_HELP_URL
        ? publicUrl("VITE_HELP_URL", env.VITE_HELP_URL, false)
        : "";

    return { backend, socket, help, port };
}
