import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/**
 * Ours, not a dependency - kept in its own section rather than in the list
 * below so it doesn't read as "a library the client happens to use" when it
 * is closer to the opposite: the recording format the backend writes every
 * season into is built on it. A place worth being found from.
 */
const OUR_PROJECTS = [
    {
        name: "molten",
        description:
            "High-performance, protobuf-based stream format for recording and broadcasting real-time pixel grids and collaborative canvases",
        license: "MPL-2.0",
        url: "https://github.com/pixelate-it/molten",
    },
] as const;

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
    /* Not an npm dependency - the glyphs under public/images/icons/ (gear,
       lightning-charge, search, ...) are lifted straight from this set and
       kept as static SVGs, recolored, rather than pulled in as a package.
       Attribution is owed regardless of how it was consumed. */
    {
        name: "bootstrap-icons",
        version: null,
        license: "MIT",
        url: "https://github.com/twbs/icons",
    },
] as const;

export const OpenSourceModalBody = () => {
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper}>
            <div className={styles.section}>
                <div className={styles.sectionTitle}>{t("about.our_projects")}</div>
                <div className={styles.list}>
                    {OUR_PROJECTS.map((project) => (
                        <a
                            className={styles.line}
                            key={project.name}
                            href={project.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={project.description}
                        >
                            <div className={styles.name}>{project.name}</div>
                            <div className={styles.license}>
                                {project.license}
                            </div>
                        </a>
                    ))}
                </div>
            </div>

            <hr className={styles.divider} />

            <div className={styles.section}>
                <div className={styles.sectionTitle}>
                    {t("about.libraries_used")}
                </div>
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
                                {dep.version && (
                                    <span className={styles.version}>
                                        {dep.version}
                                    </span>
                                )}
                            </div>
                            <div className={styles.license}>
                                {dep.license}
                            </div>
                        </a>
                    ))}
                </div>
            </div>
        </div>
    );
};
