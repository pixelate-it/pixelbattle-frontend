import { networkConfig } from "./vite/network.ts";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";

import { dependencyVersions, preload, projectLicenses } from "./vite/index.ts";

import browserslist from "browserslist";
import { browserslistToTargets } from "lightningcss";

import { resolve } from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), ["VITE_", "FRONTEND_PORT"]);
    const { backend, socket, help, port } = networkConfig(env);
    const server = { port, strictPort: true };
    const sourceUrl =
        env.VITE_SOURCE_URL ||
        "https://github.com/pixelate-it/pixelbattle-frontend";

    return {
        resolve: {
            alias: {
                react: "preact/compat",
                "react-dom": "preact/compat",
                "@proto": resolve(import.meta.dirname, "./src/proto"),
                "@shared": resolve(import.meta.dirname, "./shared"),
                "@protocol": resolve(import.meta.dirname, "./proto"),
                "@locales": resolve(import.meta.dirname, "./i18n/i18n"),
                "@config": resolve(import.meta.dirname, "./src/config.ts"),
                "@classes": resolve(import.meta.dirname, "./src/classes"),
                "@components": resolve(import.meta.dirname, "./src/components"),
                "@hooks": resolve(import.meta.dirname, "./src/hooks"),
                "@interfaces": resolve(import.meta.dirname, "./src/interfaces"),
                "@migrations": resolve(import.meta.dirname, "./src/migrations"),
                "@pages": resolve(import.meta.dirname, "./src/pages"),
                "@stores": resolve(import.meta.dirname, "./src/stores"),
                "@utils": resolve(import.meta.dirname, "./src/utils"),
                "@pixelate-it/planar": resolve(
                    import.meta.dirname,
                    "./planar/src/index.ts",
                ),
            },
        },
        plugins: [
            {
                name: "renderer-metadata",
                enforce: "post",
                generateBundle(_, bundle) {
                    const hasPlanar = Object.values(bundle).some(
                        (output) =>
                            output.type === "chunk" &&
                            output.moduleIds.some((id) =>
                                id.endsWith("/planar/src/renderer.ts"),
                            ),
                    );

                    if (!hasPlanar) this.error("Missing Planar renderer");

                    this.emitFile({
                        type: "asset",
                        fileName: "renderer.json",
                        source: JSON.stringify({
                            renderer: "planar",
                            scripts: Object.keys(bundle)
                                .filter((file) => file.endsWith(".js"))
                                .sort(),
                        }),
                    });
                },
            },
            preact({ devToolsEnabled: true, devtoolsInProd: false }),
            preload(backend),
            projectLicenses(sourceUrl),
        ],
        server,
        preview: { ...server },
        define: {
            "import.meta.env.VITE_BACKEND": JSON.stringify(backend),
            "import.meta.env.VITE_SOCKET": JSON.stringify(socket),
            "import.meta.env.VITE_HELP_URL": JSON.stringify(help),
            __FRONTEND_SOURCE__: JSON.stringify(sourceUrl),
            // The credits list in the settings reads its versions from here,
            // so a dependency bump can't leave them behind.
            __DEPENDENCY_VERSIONS__: JSON.stringify(
                dependencyVersions(import.meta.dirname),
            ),
        },
        build: {
            license: { fileName: "dependencies.txt" },
            rollupOptions: {
                input: {
                    main: resolve(import.meta.dirname, "index.html"),
                    404: resolve(import.meta.dirname, "404.html"),
                },
                external: ["preact-render-to-string"],
            },
            chunkSizeWarningLimit: 1024,
            modulePreload: true,
            cssCodeSplit: true,
            cssMinify: "lightningcss",
        },
        css: {
            transformer: "lightningcss",
            lightningcss: {
                targets: browserslistToTargets(browserslist(">= 0.25%")),
                drafts: {
                    customMedia: true,
                },
            },
        },
        test: {
            environment: "jsdom",
            include: ["src/**/*.test.ts"],
            setupFiles: ["./src/test-setup.ts"],
            server: {
                deps: {
                    // Inline react-colorful so Vite resolves React through Preact.
                    inline: ["zustand", "react-colorful"],
                },
            },
        },
    };
});
