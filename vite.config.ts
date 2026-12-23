import { networkConfig } from "./vite/network.ts";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import alias from "@rollup/plugin-alias";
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
        plugins: [
            alias({
                entries: {
                    react: "preact/compat",
                    "react-dom": "preact/compat",
                    "@place-renderer": resolve(
                        import.meta.dirname,
                        env.VITE_RENDERER === "planar"
                            ? "./src/components/Place/planar/PlaceApp.ts"
                            : "./src/components/Place/internal/PlaceApp.ts",
                    ),
                    "@pixelate-it/planar": resolve(
                        import.meta.dirname,
                        "./planar/src/index.ts",
                    ),
                    "@proto": resolve(import.meta.dirname, "./src/proto"),
                    "@shared": resolve(import.meta.dirname, "./shared"),
                    "@protocol": resolve(import.meta.dirname, "./proto"),
                    "@locales": resolve(import.meta.dirname, "./i18n/i18n"),
                    "@config": resolve(import.meta.dirname, "./src/config.ts"),
                    "@classes": resolve(import.meta.dirname, "./src/classes"),
                    "@components": resolve(
                        import.meta.dirname,
                        "./src/components",
                    ),
                    "@hooks": resolve(import.meta.dirname, "./src/hooks"),
                    "@interfaces": resolve(
                        import.meta.dirname,
                        "./src/interfaces",
                    ),
                    "@migrations": resolve(
                        import.meta.dirname,
                        "./src/migrations",
                    ),
                    "@pages": resolve(import.meta.dirname, "./src/pages"),
                    "@stores": resolve(import.meta.dirname, "./src/stores"),
                    "@utils": resolve(import.meta.dirname, "./src/utils"),
                    "@place-internal": resolve(
                        import.meta.dirname,
                        "./src/components/Place/internal",
                    ),
                },
            }),
            {
                name: "renderer-metadata",
                enforce: "post",
                generateBundle(_, bundle) {
                    const engines = new Set<string>();

                    for (const output of Object.values(bundle)) {
                        if (output.type !== "chunk") continue;

                        for (const id of output.moduleIds) {
                            if (
                                id.includes("/node_modules/pixi.js/") ||
                                id.includes("/node_modules/pixi-viewport/")
                            ) {
                                engines.add("pixi");
                            }

                            if (id.endsWith("/Place/planar/PlaceApp.ts"))
                                engines.add("planar");
                            if (id.endsWith("/Place/internal/PlaceApp.ts"))
                                engines.add("pixi");
                        }
                    }

                    if (engines.size !== 1)
                        this.error("Expected exactly one Place renderer");

                    this.emitFile({
                        type: "asset",
                        fileName: "renderer.json",
                        source: JSON.stringify({
                            renderer: [...engines][0],
                            scripts: Object.keys(bundle)
                                .filter((file) => file.endsWith(".js"))
                                .sort(),
                        }),
                    });
                },
            },
            preact({ devToolsEnabled: true, devtoolsInProd: false }),
            preload(backend),
            projectLicenses(sourceUrl, env.VITE_RENDERER === "planar"),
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
                // output: {
                //     manualChunks(id) {
                //         if (/node_modules\/.*preact.*/.test(id)) {
                //             return "preact";
                //         }

                //         if (/node_modules\/.*pixi.*/.test(id)) {
                //             return "render";
                //         }
                //     }
                // }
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
            /* Left at the default pool ("forks", isolate: true), which tears
             * down and rebuilds a jsdom environment for every test file -
             * 38 of them, 63% of the suite's own tracked time per vitest's
             * own performance warning. Both alternatives it suggests turned
             * out to cost more than that warning does:
             *
             * isolate: false (same pool, one shared environment and module
             * registry per worker instead of one per file) passed locally
             * but broke in CI: PlaceApp.test.ts and pickColorAt.test.ts,
             * scheduled alongside PlaceOverlay/index.test.ts in the same
             * worker, got a null 2D canvas context and a pixi texture
             * source pixi itself no longer recognised. Nothing in this
             * suite resets pixi's own module-level renderer/texture
             * registries between files, so two files sharing one JS
             * environment corrupted each other's - not caught locally only
             * because the local run happened not to schedule those files
             * together.
             *
             * pool: "vmThreads" keeps real per-file isolation (a fresh V8
             * vm.Context, not merely a fresh jsdom) and fixed that, but
             * broke on pixi's earcut dependency instead: earcut ships an ES
             * module inside a CommonJS package, which a real per-file
             * environment tolerates and a vm.Context does not - "Unexpected
             * token 'export'". Neither server.deps.inline nor
             * ssr.noExternal moved it; likely a vmThreads-specific gap in
             * how it resolves dependencies, not something fixable from this
             * config file. Not worth it for a suite this size - see
             * fix/test-warnings for both attempts, if this is ever worth
             * revisiting. */
            // Both rejected above, so the hints that suggest them (one
            // fires as "Environment", the other as "Isolate") have nothing
            // left to say - silenced rather than reappearing on every run
            // to point at a tradeoff already made.
            experimental: {
                diagnostics: {
                    environment: false,
                    isolate: false,
                },
            },
            include: ["src/**/*.test.ts"],
            setupFiles: ["./src/test-setup.ts"],
            // The react -> preact/compat aliases above come from
            // @rollup/plugin-alias, which vitest does not consult when
            // resolving a bare "react" out of node_modules (react-colorful
            // does exactly that). Without these, importing any component that
            // reaches the ColorPicker fails to load at all.
            alias: {
                react: "preact/compat",
                "react-dom": "preact/compat",
            },
            server: {
                deps: {
                    // react-colorful is here so the alias above reaches it:
                    // an externalized dep is resolved by Node, which knows
                    // nothing about vite's aliases.
                    inline: ["zustand", "react-colorful"],
                },
            },
        },
    };
});
