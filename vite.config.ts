import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import alias from "@rollup/plugin-alias";
import preact from "@preact/preset-vite";

import { preload } from "./vite/index.ts";

import browserslist from "browserslist";
import { browserslistToTargets } from "lightningcss";

import { resolve } from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd());

    return {
        plugins: [
            alias({
                entries: [
                    { find: "react", replacement: "preact/compat" },
                    { find: "react-dom", replacement: "preact/compat" },
                    {
                        find: "@proto",
                        replacement: resolve(import.meta.dirname, "./src/proto")
                    },
                    {
                        find: "@shared",
                        replacement: resolve(import.meta.dirname, "./shared")
                    },
                    {
                        find: "@protocol",
                        replacement: resolve(import.meta.dirname, "./proto")
                    },
                    {
                        find: "@locales",
                        replacement: resolve(import.meta.dirname, "./i18n/i18n")
                    },

                    {
                        find: "@config",
                        replacement: resolve(
                            import.meta.dirname,
                            "./src/config.ts"
                        )
                    },
                    {
                        find: "@classes",
                        replacement: resolve(
                            import.meta.dirname,
                            "./src/classes"
                        )
                    },
                    {
                        find: "@components",
                        replacement: resolve(
                            import.meta.dirname,
                            "./src/components"
                        )
                    },
                    {
                        find: "@hooks",
                        replacement: resolve(import.meta.dirname, "./src/hooks")
                    },
                    {
                        find: "@interfaces",
                        replacement: resolve(
                            import.meta.dirname,
                            "./src/interfaces"
                        )
                    },
                    {
                        find: "@migrations",
                        replacement: resolve(
                            import.meta.dirname,
                            "./src/migrations"
                        )
                    },
                    {
                        find: "@pages",
                        replacement: resolve(import.meta.dirname, "./src/pages")
                    },
                    {
                        find: "@stores",
                        replacement: resolve(
                            import.meta.dirname,
                            "./src/stores"
                        )
                    },
                    {
                        find: "@utils",
                        replacement: resolve(import.meta.dirname, "./src/utils")
                    },

                    {
                        find: "@place-internal",
                        replacement: resolve(
                            import.meta.dirname,
                            "./src/components/Place/internal"
                        )
                    }
                ]
            }),
            preact({ devToolsEnabled: true, devtoolsInProd: false }),
            preload(env.VITE_BACKEND)
        ],
        build: {
            rollupOptions: {
                input: {
                    main: resolve(import.meta.dirname, "index.html"),
                    404: resolve(import.meta.dirname, "404.html")
                },
                external: ["preact-render-to-string"]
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
            cssMinify: "lightningcss"
        },
        css: {
            transformer: "lightningcss",
            lightningcss: {
                targets: browserslistToTargets(browserslist(">= 0.25%")),
                drafts: {
                    customMedia: true
                }
            }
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
            include: ["src/**/*.test.ts"],
            setupFiles: ["./src/test-setup.ts"],
            // The react -> preact/compat aliases above come from
            // @rollup/plugin-alias, which vitest does not consult when
            // resolving a bare "react" out of node_modules (react-colorful
            // does exactly that). Without these, importing any component that
            // reaches the ColorPicker fails to load at all.
            alias: {
                react: "preact/compat",
                "react-dom": "preact/compat"
            },
            // no .env file in CI - config.ts needs some parseable URL
            env: {
                VITE_BACKEND: env.VITE_BACKEND || "http://localhost:8081"
            },
            server: {
                deps: {
                    // react-colorful is here so the alias above reaches it:
                    // an externalized dep is resolved by Node, which knows
                    // nothing about vite's aliases.
                    inline: ["zustand", "react-colorful"]
                }
            }
        }
    };
});
