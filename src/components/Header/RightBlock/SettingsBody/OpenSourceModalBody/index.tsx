import styles from "./index.module.css";

/**
 * The libraries the client ships to every visitor's browser, not the
 * project's own dependency tree - build tooling (Vite, TypeScript, Vitest,
 * ...) never leaves the machine it built on, so it has no attribution to
 * make here. Kept as a plain list rather than read from package.json at
 * build time: dependencies here are the ones actually imported into app
 * code, and that is a decision made by hand each time one is added, not
 * something derivable from the lockfile alone.
 */
const DEPENDENCIES = [
    {
        name: "preact",
        version: "10.29.8",
        license: "MIT",
        url: "https://github.com/preactjs/preact",
    },
    {
        name: "preact-iso",
        version: "2.12.2",
        license: "MIT",
        url: "https://github.com/preactjs/preact-iso",
    },
    {
        name: "pixi.js",
        version: "8.20.1",
        license: "MIT",
        url: "https://github.com/pixijs/pixijs",
    },
    {
        name: "pixi-viewport",
        version: "6.0.3",
        license: "MIT",
        url: "https://github.com/davidfig/pixi-viewport",
    },
    {
        name: "zustand",
        version: "5.0.15",
        license: "MIT",
        url: "https://github.com/pmndrs/zustand",
    },
    {
        name: "es-toolkit",
        version: "1.52.0",
        license: "MIT",
        url: "https://github.com/toss/es-toolkit",
    },
    {
        name: "mitt",
        version: "3.0.1",
        license: "MIT",
        url: "https://github.com/developit/mitt",
    },
    {
        name: "react-colorful",
        version: "5.8.0",
        license: "MIT",
        url: "https://github.com/omgovich/react-colorful",
    },
    {
        name: "idb-keyval",
        version: "6.3.0",
        license: "Apache-2.0",
        url: "https://github.com/jakearchibald/idb-keyval",
    },
    {
        name: "@bufbuild/protobuf",
        version: "2.14.0",
        license: "Apache-2.0 / BSD-3-Clause",
        url: "https://github.com/bufbuild/protobuf-es",
    },
] as const;

export const OpenSourceModalBody = () => (
    <div className={styles.list}>
        {DEPENDENCIES.map((dep) => (
            <a
                className={styles.line}
                key={dep.name}
                href={dep.url}
                target="_blank"
                rel="noopener noreferrer"
            >
                <div className={styles.name}>
                    {dep.name}
                    <span className={styles.version}>{dep.version}</span>
                </div>
                <div className={styles.license}>{dep.license}</div>
            </a>
        ))}
    </div>
);
