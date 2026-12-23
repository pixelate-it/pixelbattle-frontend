import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

// Vite collects bundled npm licenses separately. Submodules and static
// assets can be absent from the JS module graph.
const notices = {
    "pixelbattle-frontend": "LICENSE",
    "pixelbattle-protocol": "proto/LICENSE",
    "pixelbattle-shared": "shared/LICENSE",
    "pixelbattle-i18n": "i18n/LICENSE",
    "Bootstrap Icons": "public/images/icons/LICENSE.txt",
    Montserrat: "node_modules/@fontsource/montserrat/LICENSE",
    "Additional dependency notices": "THIRD_PARTY_NOTICES.txt",
};

export function projectLicenses(sourceUrl: string, planar = false): Plugin {
    const url = new URL(sourceUrl);
    if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
    )
        throw new Error(
            "VITE_SOURCE_URL must be a public HTTP(S) URL without credentials",
        );

    return {
        name: "project-licenses",
        apply: "build",
        generateBundle() {
            const sections = [
                `Source code: ${sourceUrl}`,
                "Bundled dependencies: dependencies.txt",
            ];
            if (planar) {
                sections.push(
                    "Planar (https://github.com/pixelate-it/planar)",
                    readFileSync(
                        resolve(import.meta.dirname, "../planar/LICENSE"),
                        "utf8",
                    ).trim(),
                );
            }

            for (const [name, path] of Object.entries(notices)) {
                const file = resolve(import.meta.dirname, "..", path);
                sections.push(name, readFileSync(file, "utf8").trim());
            }
            this.emitFile({
                type: "asset",
                fileName: "licenses.txt",
                source: sections.join("\n\n") + "\n",
            });
        },
        transformIndexHtml() {
            return [
                {
                    tag: "link",
                    attrs: { rel: "license", href: "/licenses.txt" },
                },
            ];
        },
    };
}
