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
 * make here. The names are a plain list rather than read from
 * package.json: dependencies here are the ones actually imported into app
 * code, and that is a decision made by hand each time one is added, not
 * something derivable from the lockfile alone. The versions are not - they
 * come from what is installed at build time (`__DEPENDENCY_VERSIONS__`, see
 * vite.config.ts), since typed in by hand they fell behind every bump.
 */
export const DEPENDENCIES = [
    {
        name: "preact",
        license: "MIT",
        url: "https://github.com/preactjs/preact",
    },
    {
        name: "preact-iso",
        license: "MIT",
        url: "https://github.com/preactjs/preact-iso",
    },
    {
        name: "pixi.js",
        license: "MIT",
        url: "https://github.com/pixijs/pixijs",
    },
    {
        name: "pixi-viewport",
        license: "MIT",
        url: "https://github.com/davidfig/pixi-viewport",
    },
    {
        name: "zustand",
        license: "MIT",
        url: "https://github.com/pmndrs/zustand",
    },
    {
        name: "es-toolkit",
        license: "MIT",
        url: "https://github.com/toss/es-toolkit",
    },
    {
        name: "mitt",
        license: "MIT",
        url: "https://github.com/developit/mitt",
    },
    {
        name: "react-colorful",
        license: "MIT",
        url: "https://github.com/omgovich/react-colorful",
    },
    {
        name: "idb-keyval",
        license: "Apache-2.0",
        url: "https://github.com/jakearchibald/idb-keyval",
    },
    {
        name: "@bufbuild/protobuf",
        license: "Apache-2.0 / BSD-3-Clause",
        url: "https://github.com/bufbuild/protobuf-es",
    },
    /* Not an npm dependency - the glyphs under public/images/icons/ (gear,
       lightning-charge, search, ...) are lifted straight from this set and
       kept as static SVGs, recolored, rather than pulled in as a package.
       Attribution is owed regardless of how it was consumed. */
    {
        name: "bootstrap-icons",
        npm: false,
        license: "MIT",
        url: "https://github.com/twbs/icons",
    },
] as const;

/** Undefined for an entry that is not an npm package, so it shows no version. */
export function dependencyVersion(
    dep: (typeof DEPENDENCIES)[number],
): string | undefined {
    return "npm" in dep ? undefined : __DEPENDENCY_VERSIONS__[dep.name];
}

export const OpenSourceModalBody = () => {
    const { t } = useTranslation();

    return (
        <div className={styles.wrapper}>
            <div className={styles.section}>
                <div className={styles.sectionTitle}>
                    {t("about.our_projects")}
                </div>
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
                    {DEPENDENCIES.map((dep) => {
                        const version = dependencyVersion(dep);

                        return (
                            <a
                                className={styles.line}
                                key={dep.name}
                                href={dep.url}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <div className={styles.name}>
                                    {dep.name}
                                    {version && (
                                        <span className={styles.version}>
                                            {version}
                                        </span>
                                    )}
                                </div>
                                <div className={styles.license}>
                                    {dep.license}
                                </div>
                            </a>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};
