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
                }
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
            /* Default pool ("forks", isolate: true) tears down and rebuilds
             * a jsdom environment for every single test file - 38 of them,
             * 63% of the suite's own tracked time per vitest's own
             * reporting.
             *
             * Tried pool: "vmThreads" first (vitest's other suggestion for
             * this warning) - it runs each file in its own V8 vm.Context
             * instead of a real jsdom-per-worker, and that context is
             * missing globals jsdom normally sets up: crypto.subtle came
             * back undefined (sha256.test.ts, which checks the PoW solver
             * against the real WebCrypto digest) and pixi's earcut dep
             * needed adding to server.deps.inline to resolve at all. Not
             * worth chasing every gap a vm context opens up versus real
             * jsdom.
             *
             * isolate: false keeps the default pool (still real jsdom, still
             * Node) and just stops rebuilding the environment per file -
             * every test in a worker now shares one jsdom and one module
             * registry. Nothing in this suite resets a zustand store or
             * other module-level singleton between files by hand, so this
             * does carry a real risk of one file's leftover state leaking
             * into the next - worth watching for if a test starts failing
             * only when run alongside others. */
            isolate: false,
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
