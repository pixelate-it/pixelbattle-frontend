import { describe, expect, test } from "vitest";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";

/**
 * The classes<->stores import rule, held by a test because nothing else here
 * can hold it.
 *
 * `src/classes/AppFetch.ts` and `src/classes/AppWebSocket.ts` need several
 * stores; several stores need `AppFetch`/`AppImage`/`AppColor`/`AppOverlay`.
 * Importing either side's *barrel* (`@classes`, `@stores`) from the other
 * turns that into a real ES-module cycle - and Vite's dev server is the one
 * place that actually walks the graph in an order that can expose it
 * (`esbuild`'s per-file transform and Rollup's production bundling both
 * tolerate it by luck of their own resolution strategies, so `yarn
 * typecheck`, `yarn test` and `yarn build` all stay green regardless - only a
 * real `yarn dev`, freshly started, throws "Cannot access 'config' before
 * initialization" out of `stores/keyboard.ts`). That gap is what let this
 * regress silently once already, twice in the same afternoon.
 *
 * The fix is leaf imports (`@classes/AppFetch`, `@stores/place`, ...) at
 * every file that is actually part of the cycle - which is not obviously
 * "every file", so the temptation to reach for the convenient barrel import
 * on a new one is real and will not announce itself the way a type error
 * does. This is the guard for exactly that: it does not require anyone to
 * remember the incident, only to run the test suite.
 *
 * One thing this deliberately does NOT catch: `stores/place.ts` needs
 * `@place-internal` (`PlaceContainer`), whose own component tree imports the
 * `@stores` barrel freely and correctly - that is a real, wider path back
 * into the cycle that no directory-scoped rule like this one can see. It is
 * closed today by `AppWebSocket.onOpen`'s dynamic `import("@stores/place")`
 * rather than by anything this test enforces. If a *third* domain ever ends
 * up on both sides of this the way `components/Place/internal` did, this
 * test will pass while the app still crashes in dev - checked by actually
 * running `yarn dev` fresh, not by this file alone.
 */

const SRC = join(import.meta.dirname);
const CLASSES = join(SRC, "classes");
const STORES = join(SRC, "stores");

function sourceFiles(dir: string): string[] {
    return readdirSync(dir)
        .filter((entry) => entry.endsWith(".ts") && !entry.endsWith(".test.ts"))
        .map((entry) => join(dir, entry));
}

/**
 * Whether `file` writes the bare barrel specifier anywhere - as a value
 * import, a whole-declaration `import type`, or a per-specifier `{ type X }`.
 * All three read as "safely erased" from the source; only the first two
 * actually are (see `AppOverlay.ts`'s own history). Rather than track which
 * form is currently safe, the rule is simpler and harder to get wrong: this
 * specifier does not appear in this file's imports at all.
 */
function referencesBarrel(file: string, specifier: string): boolean {
    const source = readFileSync(file, "utf-8");
    const re = new RegExp(`from\\s+"${specifier}"`);

    return re.test(source);
}

describe("classes<->stores import discipline", () => {
    test("nothing under src/classes imports the @stores barrel", () => {
        const offenders = sourceFiles(CLASSES)
            .filter((file) => referencesBarrel(file, "@stores"))
            .map((file) => file.slice(SRC.length + 1));

        expect(offenders).toEqual([]);
    });

    test("nothing under src/stores imports the @classes barrel", () => {
        const offenders = sourceFiles(STORES)
            .filter((file) => referencesBarrel(file, "@classes"))
            .map((file) => file.slice(SRC.length + 1));

        expect(offenders).toEqual([]);
    });

    /**
     * `config.ts` and `utils/tag.ts` are not stores or classes themselves,
     * but both sit on the classes side of the same cycle (each needs
     * `AppColor`), so the same rule applies to them by name rather than by
     * directory.
     */
    test("config.ts and utils/tag.ts import @classes/AppColor, not the barrel", () => {
        const files = [join(SRC, "config.ts"), join(SRC, "utils", "tag.ts")];
        const offenders = files
            .filter((file) => referencesBarrel(file, "@classes"))
            .map((file) => file.slice(SRC.length + 1));

        expect(offenders).toEqual([]);
    });
});
