import { describe, expect, it } from "vitest";
import {
    ClientNotificationMap,
    ConnectionNotificationMap,
    ServerNotificationDetailsMap,
    ServerNotificationMap,
} from "./notificationMap";
import en from "../locales/en.json";
import enCatalog from "@locales/en.json";
import { flattenKeys } from "./i18n";

const NOW = new Date("2026-07-26T18:00:00.000Z").getTime();
const DAY = 24 * 60 * 60 * 1000;

const disbandCooldown = ServerNotificationDetailsMap.TagDisbandCooldown;

describe("TagDisbandCooldown copy", () => {
    it("names the wait rather than calling it 'a while'", () => {
        const copy = disbandCooldown(
            { until: NOW + 7 * DAY - 60_000 },
            "ru",
            NOW,
        );

        expect(copy?.message).toBe("notifications.youll_be_able_to_found_another_one_time");
        expect(copy?.vars).toEqual({ time: "через 7 дней" });
    });

    it("counts in the language the player is reading", () => {
        const copy = disbandCooldown({ until: NOW + 3 * DAY }, "en", NOW);

        expect(copy?.vars).toEqual({ time: "in 3 days" });
    });

    /* The static entry is the fallback for both of these, so it has to keep
     * saying something sensible on its own. */
    it("declines a response that carries no deadline", () => {
        expect(disbandCooldown({}, "ru", NOW)).toBeNull();
        expect(disbandCooldown({ until: "soon" }, "ru", NOW)).toBeNull();
    });

    it("declines a deadline that has already passed", () => {
        // A client clock running ahead of the server's.
        expect(disbandCooldown({ until: NOW - 1000 }, "ru", NOW)).toBeNull();
    });

    it("has a static entry to fall back to", () => {
        expect(ServerNotificationMap.TagDisbandCooldown.message).not.toContain(
            "{{",
        );
    });
});

describe("EntityNotFound copy", () => {
    const notFound = ServerNotificationDetailsMap.EntityNotFound;

    it("says what a missing tag most likely means", () => {
        const copy = notFound({ entity: "tag" }, "ru", NOW);

        expect(copy?.title).toBe("notifications.tag_not_found_s");
    });

    /* Anything else falls through to the generic entry rather than claiming
     * a disband for, say, a missing user. */
    it("leaves other entities to the generic copy", () => {
        expect(notFound({ entity: "user" }, "ru", NOW)).toBeNull();
        expect(notFound({}, "ru", NOW)).toBeNull();
        expect(ServerNotificationMap.EntityNotFound).toBeDefined();
    });
});

describe("translations", () => {
    /* These strings never appear inside a t("...") call - the card is handed a
     * key the store put there - so nothing else notices when one has no
     * English entry. Which is how a Russian "the game is open in another tab"
     * came to sit under an English "No connection" in the same stack. Most
     * copy has since moved to dot-namespaced keys in the pixelbattle-i18n
     * catalog - check both that and whatever's left of the legacy dict. */
    const dictionary = en as Record<string, string>;
    const catalogKeys = new Set(flattenKeys(enCatalog));

    const copies = [
        ...Object.entries(ClientNotificationMap),
        ...Object.entries(ConnectionNotificationMap),
        ...Object.entries(ServerNotificationMap),
        /* The detail-aware entries write their own copy, so probe them with a
         * shape permissive enough that each one answers. */
        ...Object.entries(ServerNotificationDetailsMap)
            .map(
                ([code, write]) =>
                    [
                        code,
                        write(
                            { entity: "tag", until: Date.now() + 60_000 },
                            "en",
                        ),
                    ] as const,
            )
            .filter(([, copy]) => copy !== null),
    ] as [string, { title: string; message: string }][];

    it("has an English entry for every notification string", () => {
        const missing = copies.flatMap(([code, copy]) =>
            [copy.title, copy.message]
                .filter((text) => !(text in dictionary) && !catalogKeys.has(text))
                .map((text) => `${code}: ${text}`),
        );

        expect(missing).toEqual([]);
    });
});
