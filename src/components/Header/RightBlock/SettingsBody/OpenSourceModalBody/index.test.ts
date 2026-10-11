import { describe, expect, it } from "vitest";
import { DEPENDENCIES, dependencyVersion } from "./index";

describe("credits", () => {
    /* A name that is not in package.json's dependencies - a typo, or a
     * package since removed - would otherwise just lose its version without
     * a word. */
    it("finds an installed version for every npm entry", () => {
        const missing = DEPENDENCIES.filter(
            (dep) => !("npm" in dep) && !dependencyVersion(dep),
        ).map((dep) => dep.name);

        expect(missing).toEqual([]);
    });

    it("shows no version for an entry that is not an npm package", () => {
        const icons = DEPENDENCIES.find(
            (dep) => dep.name === "bootstrap-icons",
        )!;

        expect(dependencyVersion(icons)).toBeUndefined();
    });
});
