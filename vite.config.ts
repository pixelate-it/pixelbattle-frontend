import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import alias from "@rollup/plugin-alias";
import preact from "@preact/preset-vite";

import glsl from "vite-plugin-glsl";
import { preload } from "./vite";

import browserslist from "browserslist";
import { browserslistToTargets } from "lightningcss";

import { resolve } from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd());

    return {
        plugins: [
            glsl({
                warnDuplicatedImports: true,
                defaultExtension: "glsl",
                include: ["**/*.frag", "**/*.glsl", "**/*.vert"],
                watch: true,
                root: "/",
                minify: process.env.NODE_ENV !== "development"
            }),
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
                    main: resolve(__dirname, "index.html"),
                    404: resolve(__dirname, "404.html")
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
            include: ["src/**/*.test.ts"],
            setupFiles: ["./src/test-setup.ts"],
            // no .env file in CI - config.ts needs some parseable URL
            env: {
                VITE_BACKEND: env.VITE_BACKEND || "http://localhost:8081"
            },
            server: {
                deps: {
                    inline: ["zustand"]
                }
            }
        }
    };
});
