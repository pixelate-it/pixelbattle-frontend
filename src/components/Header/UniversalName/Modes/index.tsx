import { useEffect, useState } from "preact/hooks";
import { useInfoStore, useModesStore } from "@stores";
import { useNow, useTranslation } from "@hooks";
import { accentColor } from "@utils";
import styles from "./index.module.css";

/**
 * What the season is being played under, in the "about the game" dropdown.
 *
 * A season with modes does not behave like a season without them, and until
 * this existed the only notice of that was the canvas misbehaving: a color
 * refused for no stated reason, art fading, something purple eating a drawing.
 * The rules belong somewhere a player can read them without being told where
 * to look, and next to the cooldown and the canvas size is where they already
 * look for how this season works.
 */
export function Modes() {
    const modes = useModesStore();
    const info = useInfoStore((state) => state.info);
    const { t } = useTranslation();

    /* Which mode's full description is unfolded, by id - a hover title
       reaches nobody on a phone, so a click on the name has to say the same
       thing where a touch can find it. */
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const states = modes.states();

    useEffect(() => {
        if (states.length) void modes.fetchManifests();
    }, [states.length]);

    /* One clock for the block, ticking only while something counts down. A
     * deadline is the one figure here that goes stale on its own - everything
     * else changes when the server says so. */
    const counting = states.some(
        (mode) => mode.infection?.respawnAt || mode.inflation?.shrinkAt,
    );
    const now = useNow(counting ? 1000 : 0);

    if (!states.length) return null;

    const area = info ? info.canvas.width * info.canvas.height : 0;

    return (
        <div className={styles.modes}>
            <p className={styles.title}>{t("modes.season_modes")}</p>

            {states.map((mode) => {
                const manifest = modes.manifest(mode.id);
                const detail = describe(mode, now, area, t);
                const isExpanded = expandedId === mode.id;

                return (
                    <div key={mode.id} className={styles.entry}>
                        <div
                            className={styles.mode}
                            style={{
                                "--accent": accentColor(manifest?.accent ?? 0),
                            }}
                        >
                            <span className={styles.swatch} />
                            <button
                                type="button"
                                className={styles.name}
                                title={
                                    manifest
                                        ? t(manifest.description)
                                        : undefined
                                }
                                onClick={(event) => {
                                    // The dropdown around this toggles itself
                                    // open/closed on any click landing inside
                                    // it - without this, expanding a
                                    // description closed the whole dropdown
                                    // instead.
                                    event.stopPropagation();
                                    setExpandedId(isExpanded ? null : mode.id);
                                }}
                            >
                                {t(manifest?.name ?? mode.id)}
                            </button>
                            {detail && (
                                <span className={styles.detail}>
                                    {detail}
                                </span>
                            )}
                        </div>

                        {isExpanded && manifest && (
                            <p className={styles.description}>
                                {t(manifest.description)}
                            </p>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

/** The one live figure a mode has, or nothing if it has none. */
function describe(
    mode: {
        infection?: { infected: number; respawnAt: number | null };
        inflation?: { share: number; shrinkAt: number | null };
    },
    now: number,
    area: number,
    t: (key: string) => string,
): string | null {
    const inflation = mode.inflation;

    if (inflation) {
        /* The share always, because it is the thing being held up and the
           number every decision is made against; the countdown beside it only
           while the canvas is actually falling. */
        const held = `${(inflation.share / 10).toFixed(1)}%`;

        if (inflation.shrinkAt === null) return held;

        const left = Math.max(0, inflation.shrinkAt - now);

        return `${held} · ${t("modes.shrinks_in")} ${countdown(left)}`;
    }

    const infection = mode.infection;
    if (!infection) return null;

    if (infection.respawnAt !== null) {
        /* Clamped at zero: the outbreak is placed by a tick, so the deadline
           passes a moment before anything happens, and a countdown that goes
           negative reads as a bug rather than as "any second now". */
        const left = Math.max(0, infection.respawnAt - now);

        return `${t("modes.outbreak_in")} ${countdown(left)}`;
    }

    if (!infection.infected) return null;

    const share = area ? Math.round((infection.infected / area) * 100) : 0;

    /* The share is what a player is actually deciding against - a thousand
       pixels is alarming on a small canvas and invisible on a large one - so
       it leads, with the count behind it for anyone who wants the figure. */
    return `${share}% (${infection.infected})`;
}

function countdown(ms: number): string {
    const total = Math.ceil(ms / 1000);
    const seconds = total % 60;

    return `${Math.floor(total / 60)}:${seconds.toString().padStart(2, "0")}`;
}
