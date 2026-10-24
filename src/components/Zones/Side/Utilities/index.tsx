import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { clamp } from "es-toolkit";
import { Button, Checkbox, Icon, WindowBox } from "@components";
import { useTranslation } from "@hooks";
import {
    clearHistoryUrl,
    useGridStore,
    useHeatmapStore,
    useInfoStore,
    usePickerStore,
    useProfileStore,
    useTerritoriesStore,
    useTimeTravelStore,
} from "@stores";
import {
    dateLocale,
    fromDateTimeInput,
    readHistoryParam,
    toDateTimeInput,
} from "@utils";
import { UserRole } from "@interfaces";
import styles from "./index.module.css";

interface UtilitiesProps {
    opened?: boolean;
    onToggle?: (opened: boolean) => void;
}

/** How many steps the slider offers across the season. */
const STEPS = 1000;

/* A slider a couple of hundred pixels wide cannot address a minute of a
 * multi-day season, so the minute is offered directly: as a step either way,
 * as a wheel notch over the slider, and as a moment typed in full. */
const STEP_MS = 60_000;

/* Hold-to-repeat on the steppers, in the shape every list scroller uses.
 *
 * The interval is deliberately longer than the store's own seek debounce
 * (SEEK_DEBOUNCE_MS): a hold should render the minutes it passes through, not
 * collapse into one request when the button is finally let go. Shorter than
 * that and the timeline winds silently, which reads as the arrows doing
 * nothing at all. */
const REPEAT_DELAY_MS = 400;
const REPEAT_EVERY_MS = 200;

/**
 * Everything that changes how the canvas is *viewed* rather than what is
 * painted on it: the heatmap, the camera lock, and the season's timeline.
 *
 * The first two used to sit in the palette bar among the tools that place
 * pixels, which is both the wrong company for a view toggle and two slots of
 * a bar that is already tight on a phone.
 */
export function Utilities({ opened, onToggle }: UtilitiesProps) {
    const { t, locale } = useTranslation();
    const info = useInfoStore((state) => state.info);
    const heatmap = useHeatmapStore();
    /* The two fields the toggle uses, not the whole store: it changes on
     * every load of the map, and this panel has no use for any of that. */
    const territories = {
        visible: useTerritoriesStore((state) => state.visible),
        toggle: useTerritoriesStore((state) => state.toggle),
    };
    const grid = useGridStore();
    // Nothing is attributed in a season without the tag war, so nothing is held.
    const tagsEnabled = info?.tagsEnabled !== false;
    const picker = usePickerStore();
    const { user } = useProfileStore();

    const travel = useTimeTravelStore();

    /* The season's own span is the timeline: startedAt to now for a running
     * season, to endedAt for a finished one. */
    const from = info?.startedAt ?? info?.startsAt ?? 0;
    const to = info?.endedAt ?? Date.now();

    /* Read once, on mount: a shared "?ts=" names the moment to restore, and it
     * must not be re-read afterwards - the store rewrites that same param on
     * every seek. */
    const [shared] = useState(() =>
        typeof window === "undefined"
            ? null
            : readHistoryParam(window.location.search),
    );
    const restored = useRef(false);

    /* Applied as soon as the season's bounds are known, which is not the first
     * render - the timeline comes from the game info, still in flight then. */
    useEffect(() => {
        if (shared === null || restored.current || !from) return;

        restored.current = true;

        /* A moment at or after the end of the timeline is the present, and the
         * present is the live canvas rather than a rendered frame. Clamping it
         * onto the timeline instead - which is what used to happen - showed
         * exactly what the player was already looking at, but dressed as
         * history: a timestamp where "Сейчас" belongs, and a button offering to
         * take them back to the present they had never left. */
        if (shared >= to) {
            clearHistoryUrl();
            return;
        }

        travel.open(from, to);
        // A link from another season would otherwise scrub off the timeline.
        travel.seek(clamp(shared, from, to));
    }, [shared, from]);

    /* Whether this panel has ever been open.
     *
     * Guards the rule below on the first render, where neither half of it is
     * settled yet: a "?ts=" link opens the panel from inside WindowBox, and
     * that reaches this component's own `opened` prop a render later - so an
     * unguarded check would close the very view the link asked for, before it
     * had drawn. */
    const everOpened = useRef(Boolean(opened));

    /* The rule is "the panel is closed, so the canvas is in the present", and
     * it is checked against both halves rather than only against the panel
     * closing. Watching the transition alone left the two able to cross: the
     * panel's controls stay live through its 0.3s close animation, so a seek
     * landing in that window turned time travel on *after* the only render
     * that would have turned it off - and the player was left in the past with
     * no panel to leave it from, which is how it was reported. */
    useEffect(() => {
        if (opened) {
            everOpened.current = true;
            return;
        }

        if (everOpened.current && travel.active) void travel.close();
    }, [opened, travel.active]);

    const span = Math.max(to - from, 1);
    const position = travel.active
        ? Math.round(((travel.at - from) / span) * STEPS)
        : STEPS;

    /* Every control here comes through this: the slider, the steppers, the
     * wheel and the typed moment all mean "show me this instant". */
    const seekTo = (at: number) => {
        /* The end of the timeline is the present, which is the live canvas
         * rather than a rendered frame - the same rule the slider's last step
         * has always followed. Only when there is something to leave, though:
         * a stepper held down at the end of the timeline would otherwise call
         * close() on every tick, and each one refetches the whole canvas. */
        if (at >= to) {
            if (travel.active) void travel.close();
            return;
        }

        if (!travel.active) travel.open(from, to);
        travel.seek(clamp(at, from, to));
    };

    /* Read from the store rather than from `travel.at` in scope: a repeating
     * step would otherwise walk away from the value it captured on the press
     * and every repeat would land on the same minute. */
    const step = (delta: number) => {
        const state = useTimeTravelStore.getState();

        seekTo((state.active ? state.at : to) + delta);
    };

    const repeat = useRef<{
        delay?: ReturnType<typeof setTimeout>;
        every?: ReturnType<typeof setInterval>;
    }>({});

    const stopRepeat = () => {
        clearTimeout(repeat.current.delay);
        clearInterval(repeat.current.every);
        repeat.current = {};
    };

    const startRepeat = (delta: number) => {
        stopRepeat();
        step(delta);

        // One step, a pause, then a run - a click stays a click, and holding
        // winds the timeline the way holding a scrollbar arrow does.
        repeat.current.delay = setTimeout(() => {
            repeat.current.every = setInterval(
                () => step(delta),
                REPEAT_EVERY_MS,
            );
        }, REPEAT_DELAY_MS);
    };

    // A hold that ends with the panel closing, or the pointer leaving the
    // button, must not leave the timeline winding on by itself. A layout
    // effect, since Preact 11 defers a passive effect's unmount cleanup until
    // after the next paint.
    useLayoutEffect(() => stopRepeat, []);

    const stamp = (value: number) =>
        new Date(value).toLocaleString(dateLocale(locale), {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
        });

    /* Nothing to scrub before a season has actually begun. Only the timeline
     * is replaced by the notice - the toggles above it apply either way. */
    const started = Boolean(info && from);

    return (
        <WindowBox
            title={t("utilities.tools")}
            onToggle={onToggle}
            defaultOpen={shared !== null}
        >
            <div className={styles.wrapper}>
                {/* Off limits while the canvas is showing the past: the heat
                    the server renders is the season's total, and there is no
                    asking it for the heat as of an hour ago. Disabled rather
                    than silently ignored, so the pairing is visible. */}
                <Checkbox
                    name="utility-heatmap"
                    syncValue={heatmap.visible}
                    disabled={travel.active}
                    onChange={() => heatmap.toggle()}
                >
                    <span
                        className={`${styles.toggle} ${
                            travel.active ? styles.unavailable : ""
                        }`}
                        title={
                            travel.active
                                ? t(
                                      "utilities.not_available_while_viewing_history",
                                  )
                                : undefined
                        }
                    >
                        <Icon icon="heat" />
                        {t("utilities.heatmap")}
                    </span>
                </Checkbox>

                {/* Off limits while viewing history for the heatmap's reason:
                    the server only knows who holds what now. */}
                {tagsEnabled && (
                    <Checkbox
                        name="utility-territories"
                        syncValue={territories.visible}
                        disabled={travel.active}
                        onChange={() => territories.toggle()}
                    >
                        <span
                            className={`${styles.toggle} ${
                                travel.active ? styles.unavailable : ""
                            }`}
                            title={
                                travel.active
                                    ? t(
                                          "utilities.not_available_while_viewing_history",
                                      )
                                    : undefined
                            }
                        >
                            <Icon icon="flag" />
                            {t("utilities.territories")}
                        </span>
                    </Checkbox>
                )}

                <Checkbox
                    name="utility-lock"
                    syncValue={picker.isEnabled.lock}
                    onChange={() => picker.toggle("lock")}
                >
                    <span className={styles.toggle}>
                        <Icon icon="lock" />
                        {t("common.lock_canvas_position")}
                    </span>
                </Checkbox>

                <Checkbox
                    name="utility-grid"
                    syncValue={grid.visible}
                    onChange={() => grid.toggle()}
                >
                    <span className={styles.toggle}>
                        <Icon icon="grid" />
                        {t("utilities.grid")}
                    </span>
                </Checkbox>

                {/* Moderator+ only, same gate the rest of the app reads
                    user.role against - see fill.route.ts. Skips the
                    client-side placement cooldown entirely, on top of the
                    shorter timing staff already get by default - see
                    useCooldownStore.start(), which re-checks the role
                    itself rather than trusting this toggle alone. */}
                {user && user.role >= UserRole.Moderator && (
                    <Checkbox
                        name="utility-bypass-cooldown"
                        syncValue={picker.isEnabled.bypassCooldown}
                        onChange={() => picker.toggle("bypassCooldown")}
                    >
                        <span className={styles.toggle}>
                            <Icon icon="lightning-charge" />
                            {t("utilities.bypass_cooldown")}
                        </span>
                    </Checkbox>
                )}

                <hr className={styles.divider} />

                <span className={styles.section}>{t("utilities.history")}</span>

                {!started ? (
                    <p className={styles.hint}>
                        {t("common.the_season_hasnt_started_yet")}
                    </p>
                ) : (
                    <>
                        <output className={styles.readout}>
                            {travel.active ? stamp(travel.at) : t("common.now")}
                            {travel.isLoading && (
                                <span className={styles.loading}>…</span>
                            )}
                        </output>

                        {/* The steppers flank the slider rather than sitting
                            under it: they are the same axis, one coarse and
                            one exact. */}
                        <div className={styles.scrubber}>
                            <button
                                type="button"
                                className={styles.step}
                                aria-label={t("utilities.a_minute_back")}
                                title={t("utilities.a_minute_back")}
                                onPointerDown={() => startRepeat(-STEP_MS)}
                                onPointerUp={stopRepeat}
                                onPointerLeave={stopRepeat}
                                onPointerCancel={stopRepeat}
                            >
                                <Icon icon="left" />
                            </button>

                            <input
                                type="range"
                                className={styles.slider}
                                min={0}
                                max={STEPS}
                                value={position}
                                /* Both descriptions, and both translated. The
                                 * steppers either side of this carry a `title`
                                 * as well as an `aria-label`, so they name
                                 * themselves on hover and these two - the ones
                                 * that actually change the date - said nothing
                                 * at all. */
                                title={t("utilities.history")}
                                aria-label={t("utilities.history")}
                                /* A notch is a minute, which is the resolution
                                 * a season-wide slider cannot offer by drag. */
                                onWheel={(event) => {
                                    event.preventDefault();
                                    step(event.deltaY < 0 ? STEP_MS : -STEP_MS);
                                }}
                                onInput={(event) => {
                                    const value = Number(
                                        event.currentTarget.value,
                                    );

                                    seekTo(
                                        value >= STEPS
                                            ? to
                                            : from + (span * value) / STEPS,
                                    );
                                }}
                            />

                            <button
                                type="button"
                                className={styles.step}
                                aria-label={t("utilities.a_minute_forward")}
                                title={t("utilities.a_minute_forward")}
                                onPointerDown={() => startRepeat(STEP_MS)}
                                onPointerUp={stopRepeat}
                                onPointerLeave={stopRepeat}
                                onPointerCancel={stopRepeat}
                            >
                                <Icon icon="left" className={styles.forward} />
                            </button>
                        </div>

                        <div className={styles.ends}>
                            <span>{stamp(from)}</span>
                            <span>
                                {travel.active ? stamp(to) : t("common.now")}
                            </span>
                        </div>

                        {/* To the minute, typed or picked. The slider spans a
                            whole season in a couple of hundred pixels, so a
                            named moment is not something it can address. */}
                        <input
                            type="datetime-local"
                            className={styles.moment}
                            title={t("utilities.exact_time")}
                            aria-label={t("utilities.exact_time")}
                            min={toDateTimeInput(from)}
                            max={toDateTimeInput(to)}
                            value={toDateTimeInput(
                                travel.active ? travel.at : to,
                            )}
                            onChange={(event) => {
                                const at = fromDateTimeInput(
                                    event.currentTarget.value,
                                );

                                if (at !== null) seekTo(at);
                            }}
                        />

                        {travel.error && (
                            <p className={styles.error}>
                                {/* The server's render budget clears on its
                                    own and the seek is retried, so it is
                                    not "couldn't load". */}
                                {travel.error === "rate_limited"
                                    ? t(
                                          "notifications.too_many_requests_please_wait_a_moment",
                                      )
                                    : t("utilities.couldnt_load")}
                            </p>
                        )}

                        {travel.active && (
                            <>
                                {/* Live pixels are dropped while this is open,
                                    so say so rather than let the canvas look
                                    frozen. */}
                                <p className={styles.hint}>
                                    {t(
                                        "utilities.new_pixels_arent_shown_while_viewing_history",
                                    )}
                                </p>
                                <Button
                                    onClick={() => void travel.close()}
                                    full
                                >
                                    {t("utilities.back_to_the_present")}
                                </Button>
                            </>
                        )}
                    </>
                )}
            </div>
        </WindowBox>
    );
}
