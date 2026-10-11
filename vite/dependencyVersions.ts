import { readFileSync } from "fs";
import { resolve } from "path";

/**
 * The installed version of every runtime dependency, keyed by package name.
 *
 * Read from each package's own package.json under node_modules rather than
 * from the ranges in ours: `^8.22.0` says what may be installed, and the
 * credits list should say what actually shipped. Under pnpm every direct
 * dependency is a symlink at node_modules/<name>, so the lookup needs no
 * resolver - and none would do, since a package whose `exports` map leaves
 * out its package.json cannot be `require`d for it.
 */
export function dependencyVersions(root: string): Record<string, string> {
    const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
    const { dependencies = {} } = read(resolve(root, "package.json"));

    return Object.fromEntries(
        Object.keys(dependencies).map((name) => [
            name,
            read(resolve(root, "node_modules", name, "package.json")).version,
        ]),
    );
}
