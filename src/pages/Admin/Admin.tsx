import { useEffect, useState } from "preact/hooks";
import { Button, Checkbox, Notifications, TextField } from "@components";
import {
    buildModes,
    ModeFields,
    ModePicker,
    seedDraft,
    type ModeDraft,
} from "./ModePicker";
import { AppFetch } from "@classes";
import { FlaggedPlayers } from "./FlaggedPlayers";
import { useInfoStore, useNotificationsStore, useProfileStore } from "@stores";
import { bus } from "@utils/events";
import {
    CANVAS_ANCHORS,
    GameStatus,
    UserRole,
    type CanvasAnchor,
    type ModeManifest,
    type ModeStopBehaviour,
    type ScheduledGame,
} from "@interfaces";
import { useTranslation } from "@hooks";
import { accentColor, dateLocale, draftValue } from "@utils";
import styles from "./index.module.css";

/* datetime-local speaks local wall-clock time with no zone, so the epoch ms
 * the API uses has to be shifted into local time on the way in and parsed back
 * as local on the way out (`new Date("2026-07-26T12:00")` is already local). */
function toLocalInput(ms: number): string {
    const local = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);

    return local.toISOString().slice(0, 16);
}

/**
 * Throws rather than returning NaN: `JSON.stringify(NaN)` is `"null"`, so an
 * unparseable date would quietly post `endsAt: null` and create an open-ended
 * season instead of surfacing the mistake.
 */
function fromLocalInput(value: string): number {
    const ms = new Date(value).getTime();

    if (!Number.isFinite(ms)) throw new Error(`invalid date: ${value}`);

    return ms;
}

/** The bounds the canvas fields advertise; the form posts nothing outside them. */
const MAX_CANVAS_SIDE = 4096;
const MIN_CANVAS_SIDE = 8;
const MIN_COOLDOWN_MS = 100;
const MAX_COOLDOWN_MS = 60_000;
/** How far in the past a start may be - the backend's `routes/past.ts`. */
const PAST_START_SLACK_MS = 60_000;
/** A mode trial's bounds - the backend's `game/entity.ts`. */
const MIN_TRIAL_MS = 60_000;
const MAX_TRIAL_MS = 7 * 24 * 60 * 60 * 1000;
/** A season name's length - `PATCH /game/:id`'s schema. */
const MAX_NAME_LENGTH = 32;
/** The largest canvas a season may have - the backend's `MAX_CANVAS_AREA`. */
const MAX_CANVAS_AREA = 1_500_000;

/**
 * A whole number within bounds, or null. These fields are plain strings and
 * `Number()` read too much as an answer: a cleared box posted 0, a stray
 * letter posted NaN - which `JSON.stringify` sends as null - and nothing kept
 * a value under the max the field advertises.
 */
function wholeIn(value: string, min: number, max: number): number | null {
    return draftValue(value, { min, max, integer: true });
}

function useStatusLabels(): Record<GameStatus, string> {
    const { t } = useTranslation();

    return {
        [GameStatus.Scheduled]: t("admin.scheduled"),
        [GameStatus.Running]: t("admin.running"),
        [GameStatus.Ended]: t("admin.ended"),
        [GameStatus.Cancelled]: t("admin.cancelled"),
    };
}

export default function Admin() {
    const { t, locale } = useTranslation();
    const dateLocaleStr = dateLocale(locale);
    const statusLabels = useStatusLabels();

    const user = useProfileStore((state) => state.user);
    const isInitialized = useProfileStore((state) => state.isInitialized);
    const info = useInfoStore((state) => state.info);
    const notify = useNotificationsStore((state) => state.addNotification);

    const [schedule, setSchedule] = useState<ScheduledGame[] | null>(null);
    const [pending, setPending] = useState<string | null>(null);

    // Game modes
    const [manifests, setManifests] = useState<ModeManifest[]>([]);
    const [draftModes, setDraftModes] = useState<string[]>([]);
    const [draftModeFields, setDraftModeFields] = useState<ModeDraft>({});
    // Same picker again, for switching one on mid-season.
    const [liveModes, setLiveModes] = useState<string[]>([]);
    const [liveModeFields, setLiveModeFields] = useState<ModeDraft>({});
    /* How long to run the modes being switched on, in hours. Blank leaves them
       on indefinitely - see AppFetch.enableMode. */
    const [trialHours, setTrialHours] = useState("");
    /* Lets a mode change resize the live canvas. Off by default, as the server
       has it: a mode that would cut the canvas the moment it starts is
       refused unless this is said in so many words. */
    const [allowResize, setAllowResize] = useState(false);
    /* Read once per action and cleared, so ticking it covers the action it
     * was ticked for. Left standing, a later switch-on or settings save of
     * an off-ladder mode went through with "resize": true as well, cutting
     * the art with nobody having agreed to that one. */
    const takeResizeConsent = () => {
        setAllowResize(false);
        return allowResize;
    };
    /* The running mode whose settings are open for editing, and the text in
       its boxes. One at a time: two half-edited forms is two ways to lose an
       edit by clicking the wrong Save. */
    const [editing, setEditing] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState<Record<string, string>>({});

    // Game settings
    const [name, setName] = useState("");
    const [cooldown, setCooldown] = useState("");

    // Canvas expansion
    const [width, setWidth] = useState("");
    const [height, setHeight] = useState("");
    const [anchor, setAnchor] = useState<CanvasAnchor>("center");

    // New game
    const [draftName, setDraftName] = useState("");
    const [draftCooldown, setDraftCooldown] = useState("500");
    const [draftWidth, setDraftWidth] = useState("100");
    const [draftHeight, setDraftHeight] = useState("100");
    /* Blank rather than "0": the corner is a thing you almost never set, and a
     * pre-filled zero invites reading it as a field that needs an answer. */
    const [draftMinX, setDraftMinX] = useState("");
    const [draftMinY, setDraftMinY] = useState("");
    const [draftStart, setDraftStart] = useState(() =>
        toLocalInput(Date.now() + 60 * 60 * 1000),
    );
    const [draftEnd, setDraftEnd] = useState("");

    const isAdmin = !!user && user.role >= UserRole.Admin;
    /* The page itself only needs Academy+ now - the flagged-players triage
     * section below is for that role, everything else on the page still
     * checks isAdmin on its own. */
    const isAcademy = !!user && user.role >= UserRole.Academy;

    // Forced: these fields are acted on, not just displayed, and a cached read
    // can be stale enough that "expand" posts the size the canvas already has
    // - which the API answers with a 200 no-op, reading as success.
    useEffect(() => {
        useInfoStore
            .getState()
            .fetchInfo(true)
            .catch(() => {});
    }, []);

    /* Seed the editable fields when the game *identity* changes - the first
     * load, or a new season starting. Re-seeding on every field change would
     * mean another admin's save (which arrives as a socket broadcast) wipes
     * whatever this one is halfway through typing. */
    useEffect(() => {
        if (!info) return;

        setName(info.name);
        setCooldown(String(info.cooldown));
        setWidth(String(info.canvas.width));
        setHeight(String(info.canvas.height));
    }, [info?.id]);

    const loadSchedule = () => {
        if (!isAdmin) return;

        AppFetch.schedule()
            .then(setSchedule)
            .catch(() => setSchedule([]));
    };

    useEffect(loadSchedule, [isAdmin]);

    /* Fetched rather than bundled: the server can be deployed ahead of this
     * build, and then it runs modes this bundle has never heard of. Public, so
     * it does not wait on the admin check. */
    useEffect(() => {
        AppFetch.modeManifests()
            .then(setManifests)
            .catch(() => setManifests([]));
    }, []);

    if (!isInitialized) {
        return <div className={styles.page}>{t("common.loading")}</div>;
    }

    if (!isAcademy) {
        return (
            <div className={styles.page}>
                <section className={styles.card}>
                    <h2 className={styles.title}>{t("admin.access_denied")}</h2>
                    <p className={styles.muted}>
                        {t(
                            "admin.this_page_is_open_to_moderation_academy_members_an",
                        )}
                    </p>
                    <Button href="/">{t("common.back_to_home")}</Button>
                </section>
            </div>
        );
    }

    const run = async (key: string, action: () => Promise<unknown>) => {
        setPending(key);

        try {
            await action();
        } catch {
            /* AppFetch already reported it as a notification */
        } finally {
            setPending(null);
        }
    };

    const notifyInvalidFields = () =>
        notify({
            type: "error",
            title: t("notifications.check_the_fields"),
            message: t("notifications.check_what_youre_sending"),
        });

    const saveSettings = () =>
        run("settings", async () => {
            const cooldownMs = wholeIn(
                cooldown,
                MIN_COOLDOWN_MS,
                MAX_COOLDOWN_MS,
            );
            if (cooldownMs === null) return notifyInvalidFields();

            /* The field's min/max are attributes a button press does not
             * check, and a cleared name was a validation 400 with nothing
             * saved. */
            const trimmed = name.trim();
            if (!trimmed || trimmed.length > MAX_NAME_LENGTH)
                return notifyInvalidFields();

            const updated = await AppFetch.patchGame({
                name: trimmed,
                cooldown: cooldownMs,
            });

            useInfoStore.setState((prev) =>
                prev.info
                    ? {
                          info: {
                              ...prev.info,
                              name: updated.name,
                              cooldown: updated.cooldown,
                          },
                      }
                    : prev,
            );

            notify({
                type: "success",
                title: t("admin.saved"),
                message: t("admin.game_settings_updated"),
            });
        });

    const expand = () =>
        run("expand", async () => {
            if (
                expandWidth === null ||
                expandHeight === null ||
                // Each side can be in range with the area still past the cap.
                expandWidth * expandHeight > MAX_CANVAS_AREA
            )
                return notifyInvalidFields();

            const updated = await AppFetch.expandCanvas({
                width: expandWidth,
                height: expandHeight,
                anchor,
            });

            /* The panel must not depend on the socket broadcast - a dropped
             * connection would otherwise leave it showing the pre-expansion
             * size indefinitely. Through the same path the broadcast takes,
             * not straight into the store: whichever of the two lands first
             * has to be the one that resyncs the image. Written directly, this
             * answer beating the broadcast left the broadcast comparing the
             * new window against itself - no resync, and every live pixel
             * dropped against an image of the old size until a reconnect. */
            bus.emit("info:canvas", updated.canvas);

            notify({
                type: "success",
                title: t("admin.canvas_expanded"),
                message: t("admin.new_size_size", {
                    size: `${updated.canvas.width}x${updated.canvas.height}`,
                }),
            });
        });

    const endNow = () =>
        run("end", async () => {
            // There is no "end immediately" endpoint - moving the scheduled
            // end into the past lets the backend's scheduler tick close the
            // game the same way it would have on its own.
            const updated = await AppFetch.patchGame({ endsAt: Date.now() });

            useInfoStore.setState((prev) =>
                prev.info
                    ? { info: { ...prev.info, endsAt: updated.endsAt } }
                    : prev,
            );

            notify({
                type: "success",
                title: t("admin.the_game_is_ending"),
                message: t("admin.this_will_take_a_few_seconds"),
            });
        });

    const createGame = () =>
        run("create", async () => {
            let startsAt: number;
            let endsAt: number | null;

            try {
                startsAt = fromLocalInput(draftStart);
                endsAt = draftEnd ? fromLocalInput(draftEnd) : null;
            } catch {
                notify({
                    type: "error",
                    title: t("admin.invalid_date"),
                    message: t("notifications.check_the_start_and_end_dates"),
                });

                return;
            }

            /* The server refuses a start more than a minute gone - a due game
             * is started by the next tick and ends the running season. Said
             * here, by name: the default is an hour after the page opened, so
             * a page left open that long submits a date that looks fine and
             * got back only "check the dates". */
            if (startsAt < Date.now() - PAST_START_SLACK_MS) {
                notify({
                    type: "error",
                    title: t("admin.invalid_date"),
                    message: t("admin.the_start_is_already_in_the_past"),
                });

                return;
            }

            const seasonCooldown = wholeIn(
                draftCooldown,
                MIN_COOLDOWN_MS,
                MAX_COOLDOWN_MS,
            );
            const seasonWidth = wholeIn(
                draftWidth,
                MIN_CANVAS_SIDE,
                MAX_CANVAS_SIDE,
            );
            const seasonHeight = wholeIn(
                draftHeight,
                MIN_CANVAS_SIDE,
                MAX_CANVAS_SIDE,
            );
            /* Omitted when blank, so the backend's own default of zero is
             * what a season gets rather than a zero this form invented. */
            const minX =
                draftMinX.trim() === ""
                    ? undefined
                    : wholeIn(draftMinX, -MAX_CANVAS_SIDE, MAX_CANVAS_SIDE);
            const minY =
                draftMinY.trim() === ""
                    ? undefined
                    : wholeIn(draftMinY, -MAX_CANVAS_SIDE, MAX_CANVAS_SIDE);

            if (
                seasonCooldown === null ||
                seasonWidth === null ||
                seasonHeight === null ||
                minX === null ||
                minY === null ||
                // Each side can be in range with the area still past the cap.
                seasonWidth * seasonHeight > MAX_CANVAS_AREA
            )
                return notifyInvalidFields();

            await AppFetch.scheduleGame({
                name: draftName.trim() || undefined,
                cooldown: seasonCooldown,
                width: seasonWidth,
                height: seasonHeight,
                minX,
                minY,
                startsAt,
                endsAt,
                modes: buildModes(manifests, draftModes, draftModeFields),
            });

            setDraftName("");
            loadSchedule();

            notify({
                type: "success",
                title: t("admin.game_scheduled"),
                message: t("admin.the_event_will_show_up_in_discord"),
            });
        });

    /**
     * Stops one mode on the season that is running right now.
     *
     * Confirmed twice over: `release` rewrites every pixel the mode painted,
     * and neither behaviour can be undone from here. The season keeps the mode
     * on its record either way - this is a stop, not an edit.
     */
    const stopMode = (id: string, behaviour: ModeStopBehaviour) =>
        run(`mode:${id}`, async () => {
            const { released, reverted } = await AppFetch.disableMode(
                id,
                behaviour,
            );

            useInfoStore.setState((prev) =>
                prev.info
                    ? {
                          info: {
                              ...prev.info,
                              modes: (prev.info.modes ?? []).map((mode) =>
                                  mode.id === id
                                      ? { ...mode, disabledAt: Date.now() }
                                      : mode,
                              ),
                          },
                      }
                    : prev,
            );

            notify({
                type: "success",
                title: reverted
                    ? t("modes.mode_reverted")
                    : t("admin.mode_stopped"),
                message: reverted
                    ? t("modes.pixels_put_back") + reverted
                    : released
                      ? t("admin.pixels_released") + released
                      : t("admin.the_pixels_are_left_as_they_are"),
            });
        });

    /**
     * Switches a mode on for the season that is running - one that was stopped,
     * or one it never declared at all.
     *
     * Safe because joining a season under way goes through the mode's
     * `onRecover` rather than its `onStart`: "rebuild yourself from this
     * canvas" is a question every mode can already answer, since that is what
     * a restart asks it.
     */
    const startMode = (id: string, config?: Record<string, unknown>) =>
        run(`mode:${id}`, async () => {
            const updated = await AppFetch.enableMode(
                id,
                config,
                undefined,
                takeResizeConsent(),
            );

            useInfoStore.setState((prev) =>
                prev.info
                    ? { info: { ...prev.info, modes: updated.modes ?? [] } }
                    : prev,
            );

            notify({
                type: "success",
                title: t("admin.mode_switched_on"),
                message: t("admin.it_picks_the_canvas_up_as_it_stands"),
            });
        });

    /**
     * Saves new settings for a mode the season is already running.
     *
     * The same endpoint that switches one on, because that is what changing a
     * running mode's settings *is* on the server: the entry is rebuilt through
     * the same validation a scheduled season goes through, and the mode is
     * handed the canvas again through `onRecover`.
     *
     * The trial window is re-sent as the time still left on it. Without that
     * this would quietly cancel it - the endpoint reads "no window" as "leave
     * it on indefinitely", which is right for switching a mode on and wrong
     * for editing one.
     */
    const saveMode = (id: string, config: Record<string, unknown>) =>
        run(`mode:${id}`, async () => {
            const entry = info?.modes?.find((mode) => mode.id === id);
            const left = entry?.trialUntil
                ? entry.trialUntil - Date.now()
                : undefined;

            /* Raised to the endpoint's floor rather than sent as is: in a
             * trial's last minute what is left is below `MIN_TRIAL_MS`, the
             * request was a validation 400, and the settings could not be
             * saved until the trial ended. A minute's overrun is the cheaper
             * answer - and one that ran out but has not been swept yet would
             * otherwise have gone up as "no window", leaving it on for good. */
            const updated = await AppFetch.enableMode(
                id,
                config,
                left === undefined ? undefined : Math.max(left, MIN_TRIAL_MS),
                takeResizeConsent(),
            );

            useInfoStore.setState((prev) =>
                prev.info
                    ? { info: { ...prev.info, modes: updated.modes ?? [] } }
                    : prev,
            );

            setEditing(null);

            notify({
                type: "success",
                title: t("admin.mode_settings_saved"),
                message: t("admin.it_picks_the_canvas_up_as_it_stands"),
            });
        });

    /** Adds modes the season never declared, one request each. */
    const addModes = () =>
        run("modes:add", async () => {
            const requested = buildModes(manifests, liveModes, liveModeFields);
            /* Blank means "leave them on". A trial is what lets a combination
               be tried on real players without scheduling a season to do it -
               and, more to the point, without anyone having to remember to
               switch it back off. */
            const hours = Number(trialHours);
            const trialMs =
                trialHours.trim() && Number.isFinite(hours) && hours > 0
                    ? Math.round(hours * 3_600_000)
                    : undefined;

            /* The field's min/max are attributes nothing enforces on a
             * button press, and out of range was a generic validation 400
             * thrown on the first mode of the batch. */
            if (
                trialMs !== undefined &&
                (trialMs < MIN_TRIAL_MS || trialMs > MAX_TRIAL_MS)
            )
                return notifyInvalidFields();

            // One consent for the batch, which is one action.
            const resize = takeResizeConsent();
            const applied: string[] = [];

            try {
                for (const mode of requested) {
                    const updated = await AppFetch.enableMode(
                        mode.id,
                        mode.config,
                        trialMs,
                        resize,
                    );
                    applied.push(mode.id);

                    useInfoStore.setState((prev) =>
                        prev.info
                            ? {
                                  info: {
                                      ...prev.info,
                                      modes: updated.modes ?? [],
                                  },
                              }
                            : prev,
                    );
                }
            } catch (err) {
                /* The ones before the failure are on. Left in the picker they
                 * read as still to do, and a second click sent them again -
                 * re-handing a running mode the canvas and, for a trial,
                 * restarting its clock. */
                setLiveModes((prev) =>
                    prev.filter((id) => !applied.includes(id)),
                );
                throw err;
            }

            setLiveModes([]);
            setLiveModeFields({});
            setTrialHours("");

            notify({
                type: "success",
                title: t("admin.modes_switched_on"),
                message: trialMs
                    ? t("admin.they_switch_themselves_off_in_hours_h", {
                          hours,
                      })
                    : t("admin.they_pick_the_canvas_up_as_it_stands"),
            });
        });

    const cancelGame = (game: ScheduledGame) =>
        run(`cancel:${game.id}`, async () => {
            /* Reloaded either way. A refusal (409) usually means the game
             * moved on - it is starting, or already has - and the row as
             * listed is then exactly what is out of date. */
            try {
                await AppFetch.cancelGame(game.id);
            } finally {
                loadSchedule();
            }
        });

    const formatDate = (ms: number) =>
        new Date(ms).toLocaleString(dateLocaleStr, {
            day: "numeric",
            month: "long",
            hour: "2-digit",
            minute: "2-digit",
        });

    const currentWidth = info?.canvas.width ?? 0;
    const currentHeight = info?.canvas.height ?? 0;
    const expandWidth = wholeIn(width, currentWidth, MAX_CANVAS_SIDE);
    const expandHeight = wholeIn(height, currentHeight, MAX_CANVAS_SIDE);
    /* Within bounds on both sides, not just "no smaller": a blank or
     * unparseable box used to compare as 0 or NaN, and nothing stopped one
     * past the maximum the field advertises. */
    const growsOnly = expandWidth !== null && expandHeight !== null;
    // What the "must be larger" warning is about - not a box left blank.
    const shrinks =
        Number(width) < currentWidth || Number(height) < currentHeight;
    const grows =
        growsOnly &&
        (expandWidth > currentWidth || expandHeight > currentHeight);

    return (
        <div className={styles.page}>
            {/* Everything on this page reports through the notification store,
                and until this was here nothing rendered it: a save refused by
                the server - a mode config the validation would not take, a
                cancelled game that had already started - failed in complete
                silence. The game view has its own copy inside the sidebar,
                which the admin page does not have. */}
            <div className={styles.notices}>
                <Notifications />
            </div>

            <header className={styles.head}>
                <h1 className={styles.title}>{t("header.control_panel")}</h1>
                <Button href="/">{t("header.to_the_canvas")}</Button>
            </header>

            {isAdmin && (
                <>
                    <section className={styles.card}>
                        <h2 className={styles.subtitle}>
                            {t("admin.current_game")}
                        </h2>

                        {info ? (
                            <>
                                <dl className={styles.facts}>
                                    <div className={styles.fact}>
                                        <dt>{t("admin.status")}</dt>
                                        <dd>{statusLabels[info.status]}</dd>
                                    </div>
                                    <div className={styles.fact}>
                                        <dt>{t("admin.canvas")}</dt>
                                        <dd>
                                            {info.canvas.width}x
                                            {info.canvas.height}
                                        </dd>
                                    </div>
                                    <div className={styles.fact}>
                                        <dt>{t("common.online")}</dt>
                                        <dd>{info.online}</dd>
                                    </div>
                                    <div className={styles.fact}>
                                        <dt>{t("admin.starts")}</dt>
                                        <dd>{formatDate(info.startsAt)}</dd>
                                    </div>
                                    <div className={styles.fact}>
                                        <dt>{t("admin.ends")}</dt>
                                        <dd>
                                            {info.endsAt
                                                ? formatDate(info.endsAt)
                                                : t("admin.not_set")}
                                        </dd>
                                    </div>
                                </dl>

                                <div className={styles.fields}>
                                    <label className={styles.field}>
                                        <span>{t("common.name")}</span>
                                        <TextField
                                            placeholder={t("common.name")}
                                            value={name}
                                            onInput={setName}
                                            min={1}
                                            max={32}
                                        />
                                    </label>
                                    <label className={styles.field}>
                                        <span>{t("admin.cooldown_ms")}</span>
                                        <TextField
                                            type="number"
                                            placeholder="500"
                                            value={cooldown}
                                            onInput={setCooldown}
                                            min={MIN_COOLDOWN_MS}
                                            max={MAX_COOLDOWN_MS}
                                        />
                                    </label>
                                </div>

                                <div className={styles.actions}>
                                    <Button
                                        onClick={saveSettings}
                                        disabled={pending !== null}
                                    >
                                        {pending === "settings"
                                            ? t("admin.saving")
                                            : t("common.save")}
                                    </Button>
                                    {info.status === GameStatus.Running && (
                                        <Button
                                            type="danger"
                                            onClick={endNow}
                                            disabled={pending !== null}
                                        >
                                            {t("admin.end_the_game")}
                                        </Button>
                                    )}
                                </div>

                                {info.status === GameStatus.Running && (
                                    <>
                                        <h3 className={styles.subtitle}>
                                            {t("modes.season_modes")}
                                        </h3>
                                        <p className={styles.muted}>
                                            {t(
                                                "admin.freeze_is_a_pause_the_pixels_stay_the_modes_own_so",
                                            )}
                                        </p>

                                        {/* Applies to switching on, saving settings
                                    and adding modes alike - all three go
                                    through the one endpoint that checks it. */}
                                        <Checkbox
                                            name="modes-allow-resize"
                                            syncValue={allowResize}
                                            onChange={setAllowResize}
                                        >
                                            {t(
                                                "admin.allow_modes_to_resize_the_canvas",
                                            )}
                                        </Checkbox>

                                        {!info.modes?.length && (
                                            <p className={styles.muted}>
                                                {t(
                                                    "admin.this_season_is_running_without_modes",
                                                )}
                                            </p>
                                        )}

                                        <ul className={styles.list}>
                                            {(info.modes ?? []).map((mode) => {
                                                const manifest = manifests.find(
                                                    (entry) =>
                                                        entry.id === mode.id,
                                                );
                                                const stopped =
                                                    !!mode.disabledAt;

                                                return (
                                                    <li
                                                        key={mode.id}
                                                        className={styles.item}
                                                    >
                                                        <div
                                                            className={
                                                                styles.itemInfo
                                                            }
                                                        >
                                                            <strong
                                                                style={{
                                                                    color:
                                                                        accentColor(
                                                                            manifest?.accent,
                                                                        ) ??
                                                                        undefined,
                                                                }}
                                                            >
                                                                {manifest
                                                                    ? t(
                                                                          manifest.name,
                                                                      )
                                                                    : mode.id}
                                                            </strong>
                                                            <span
                                                                className={
                                                                    styles.muted
                                                                }
                                                            >
                                                                {stopped
                                                                    ? t(
                                                                          "admin.stopped",
                                                                      )
                                                                    : t(
                                                                          "admin.running_2",
                                                                      )}
                                                                {/* A trial switches
                                                            itself off, so the
                                                            deadline is the
                                                            only place it is
                                                            written down. */}
                                                                {!stopped &&
                                                                    mode.trialUntil &&
                                                                    ` · ${t("common.until")} ${new Date(
                                                                        mode.trialUntil,
                                                                    ).toLocaleString(
                                                                        dateLocaleStr,
                                                                    )}`}
                                                            </span>
                                                        </div>

                                                        {stopped &&
                                                            info.status ===
                                                                GameStatus.Running && (
                                                                <div
                                                                    className={
                                                                        styles.actions
                                                                    }
                                                                >
                                                                    <Button
                                                                        onClick={() =>
                                                                            startMode(
                                                                                mode.id,
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            pending !==
                                                                            null
                                                                        }
                                                                    >
                                                                        {t(
                                                                            "admin.switch_on",
                                                                        )}
                                                                    </Button>
                                                                </div>
                                                            )}

                                                        {!stopped &&
                                                            info.status ===
                                                                GameStatus.Running && (
                                                                <div
                                                                    className={
                                                                        styles.actions
                                                                    }
                                                                >
                                                                    <Button
                                                                        onClick={() =>
                                                                            stopMode(
                                                                                mode.id,
                                                                                "release",
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            pending !==
                                                                            null
                                                                        }
                                                                    >
                                                                        {t(
                                                                            "admin.release",
                                                                        )}
                                                                    </Button>
                                                                    <Button
                                                                        type="danger"
                                                                        onClick={() =>
                                                                            stopMode(
                                                                                mode.id,
                                                                                "freeze",
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            pending !==
                                                                            null
                                                                        }
                                                                    >
                                                                        {t(
                                                                            "admin.freeze",
                                                                        )}
                                                                    </Button>
                                                                    {/* The only way
                                                                back for art a
                                                                mode painted
                                                                over, and it
                                                                only reaches as
                                                                far as
                                                                ROLLBACK_MAX_HOURS. */}
                                                                    <Button
                                                                        type="danger"
                                                                        onClick={() =>
                                                                            stopMode(
                                                                                mode.id,
                                                                                "revert",
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            pending !==
                                                                            null
                                                                        }
                                                                    >
                                                                        {t(
                                                                            "admin.revert",
                                                                        )}
                                                                    </Button>
                                                                    {manifest && (
                                                                        <Button
                                                                            onClick={() => {
                                                                                /* Seeded from what the
                                                                           season is actually
                                                                           running under - an
                                                                           editor that opens
                                                                           blank saves as
                                                                           "reset everything". */
                                                                                const open =
                                                                                    editing ===
                                                                                    mode.id;

                                                                                setEditing(
                                                                                    open
                                                                                        ? null
                                                                                        : mode.id,
                                                                                );
                                                                                if (
                                                                                    !open
                                                                                )
                                                                                    setEditDraft(
                                                                                        seedDraft(
                                                                                            manifest,
                                                                                            mode.config,
                                                                                        ),
                                                                                    );
                                                                            }}
                                                                            disabled={
                                                                                pending !==
                                                                                null
                                                                            }
                                                                        >
                                                                            {editing ===
                                                                            mode.id
                                                                                ? t(
                                                                                      "common.cancel",
                                                                                  )
                                                                                : t(
                                                                                      "admin.configure",
                                                                                  )}
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            )}

                                                        {manifest &&
                                                            editing ===
                                                                mode.id && (
                                                                <div
                                                                    className={
                                                                        styles.itemEditor
                                                                    }
                                                                >
                                                                    <p
                                                                        className={
                                                                            styles.muted
                                                                        }
                                                                    >
                                                                        {t(
                                                                            "admin.the_mode_picks_the_canvas_up_as_it_stands_now_unde",
                                                                        )}
                                                                    </p>
                                                                    <ModeFields
                                                                        manifest={
                                                                            manifest
                                                                        }
                                                                        draft={
                                                                            editDraft
                                                                        }
                                                                        disabled={
                                                                            pending !==
                                                                            null
                                                                        }
                                                                        onField={(
                                                                            field,
                                                                            value,
                                                                        ) =>
                                                                            setEditDraft(
                                                                                (
                                                                                    prev,
                                                                                ) => ({
                                                                                    ...prev,
                                                                                    [field]:
                                                                                        value,
                                                                                }),
                                                                            )
                                                                        }
                                                                    />
                                                                    <div
                                                                        className={
                                                                            styles.actions
                                                                        }
                                                                    >
                                                                        <Button
                                                                            onClick={() =>
                                                                                saveMode(
                                                                                    mode.id,
                                                                                    buildModes(
                                                                                        [
                                                                                            manifest,
                                                                                        ],
                                                                                        [
                                                                                            mode.id,
                                                                                        ],
                                                                                        {
                                                                                            [mode.id]:
                                                                                                editDraft,
                                                                                        },
                                                                                    )[0]!
                                                                                        .config,
                                                                                )
                                                                            }
                                                                            disabled={
                                                                                pending !==
                                                                                null
                                                                            }
                                                                        >
                                                                            {pending ===
                                                                            `mode:${mode.id}`
                                                                                ? t(
                                                                                      "admin.saving",
                                                                                  )
                                                                                : t(
                                                                                      "admin.save_settings",
                                                                                  )}
                                                                        </Button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                    </li>
                                                );
                                            })}
                                        </ul>

                                        {(() => {
                                            const available = manifests.filter(
                                                (manifest) =>
                                                    !info.modes?.some(
                                                        (mode) =>
                                                            mode.id ===
                                                            manifest.id,
                                                    ),
                                            );

                                            if (!available.length) return null;

                                            return (
                                                <>
                                                    <h3
                                                        className={
                                                            styles.subtitle
                                                        }
                                                    >
                                                        {t(
                                                            "admin.switch_a_mode_on",
                                                        )}
                                                    </h3>
                                                    <p className={styles.muted}>
                                                        {t(
                                                            "admin.the_mode_picks_the_canvas_up_as_it_stands_exactly",
                                                        )}
                                                    </p>

                                                    <ModePicker
                                                        manifests={available}
                                                        selected={liveModes}
                                                        draft={liveModeFields}
                                                        disabled={
                                                            pending !== null
                                                        }
                                                        onToggle={(id, on) =>
                                                            setLiveModes(
                                                                (prev) =>
                                                                    on
                                                                        ? [
                                                                              ...prev,
                                                                              id,
                                                                          ]
                                                                        : prev.filter(
                                                                              (
                                                                                  entry,
                                                                              ) =>
                                                                                  entry !==
                                                                                  id,
                                                                          ),
                                                            )
                                                        }
                                                        onField={(
                                                            id,
                                                            field,
                                                            value,
                                                        ) =>
                                                            setLiveModeFields(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    [id]: {
                                                                        ...prev[
                                                                            id
                                                                        ],
                                                                        [field]:
                                                                            value,
                                                                    },
                                                                }),
                                                            )
                                                        }
                                                    />

                                                    <div
                                                        className={
                                                            styles.fields
                                                        }
                                                    >
                                                        <label
                                                            className={
                                                                styles.field
                                                            }
                                                        >
                                                            <span>
                                                                {t(
                                                                    "admin.trial_window_hours_blank_indefinite",
                                                                )}
                                                            </span>
                                                            <TextField
                                                                type="number"
                                                                placeholder="2"
                                                                value={
                                                                    trialHours
                                                                }
                                                                onInput={
                                                                    setTrialHours
                                                                }
                                                                min={0.02}
                                                                max={168}
                                                            />
                                                        </label>
                                                    </div>

                                                    <div
                                                        className={
                                                            styles.actions
                                                        }
                                                    >
                                                        <Button
                                                            onClick={addModes}
                                                            disabled={
                                                                pending !==
                                                                    null ||
                                                                !liveModes.length
                                                            }
                                                        >
                                                            {pending ===
                                                            "modes:add"
                                                                ? t(
                                                                      "admin.switching_on",
                                                                  )
                                                                : t(
                                                                      "admin.switch_on_2",
                                                                  )}
                                                        </Button>
                                                    </div>
                                                </>
                                            );
                                        })()}
                                    </>
                                )}
                            </>
                        ) : (
                            <p className={styles.muted}>
                                {t("common.loading")}
                            </p>
                        )}
                    </section>

                    <section className={styles.card}>
                        <h2 className={styles.subtitle}>
                            {t("admin.canvas_expansion")}
                        </h2>
                        <p className={styles.muted}>
                            {t(
                                "admin.the_canvas_can_only_grow_existing_artwork_stays_wh",
                            )}
                        </p>

                        <div className={styles.fields}>
                            <label className={styles.field}>
                                <span>{t("admin.width")}</span>
                                <TextField
                                    type="number"
                                    placeholder="100"
                                    value={width}
                                    onInput={setWidth}
                                    min={currentWidth}
                                    max={MAX_CANVAS_SIDE}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.height")}</span>
                                <TextField
                                    type="number"
                                    placeholder="100"
                                    value={height}
                                    onInput={setHeight}
                                    min={currentHeight}
                                    max={MAX_CANVAS_SIDE}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.anchor")}</span>
                                <select
                                    className={styles.select}
                                    value={anchor}
                                    onChange={(event) =>
                                        setAnchor(
                                            event.currentTarget
                                                .value as CanvasAnchor,
                                        )
                                    }
                                >
                                    {CANVAS_ANCHORS.map((value) => (
                                        <option key={value} value={value}>
                                            {
                                                {
                                                    "top-left":
                                                        t("admin.top_left"),
                                                    "top-right":
                                                        t("admin.top_right"),
                                                    "bottom-left":
                                                        t("admin.bottom_left"),
                                                    "bottom-right":
                                                        t("admin.bottom_right"),
                                                    center: t("admin.centered"),
                                                }[value]
                                            }
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </div>

                        {shrinks && (
                            <p className={styles.error}>
                                {t(
                                    "notifications.the_new_size_must_be_larger_than_the_current_one",
                                )}
                            </p>
                        )}

                        <div className={styles.actions}>
                            <Button
                                onClick={expand}
                                disabled={
                                    pending !== null ||
                                    !grows ||
                                    !growsOnly ||
                                    info?.status !== GameStatus.Running
                                }
                            >
                                {pending === "expand"
                                    ? t("admin.expanding")
                                    : t("admin.expand")}
                            </Button>
                        </div>
                    </section>

                    <section className={styles.card}>
                        <h2 className={styles.subtitle}>
                            {t("admin.schedule")}
                        </h2>

                        {schedule === null ? (
                            <p className={styles.muted}>
                                {t("common.loading")}
                            </p>
                        ) : schedule.length === 0 ? (
                            <p className={styles.muted}>
                                {t("admin.no_scheduled_games")}
                            </p>
                        ) : (
                            <ul className={styles.list}>
                                {schedule.map((game) => (
                                    <li key={game.id} className={styles.item}>
                                        <div className={styles.itemInfo}>
                                            <strong>{game.name}</strong>
                                            <span className={styles.muted}>
                                                {formatDate(game.startsAt)} ·{" "}
                                                {game.canvas.width}x
                                                {game.canvas.height} ·{" "}
                                                {game.cooldown}
                                                {t("common.ms")}
                                            </span>
                                        </div>
                                        <Button
                                            type="danger"
                                            onClick={() => cancelGame(game)}
                                            disabled={pending !== null}
                                        >
                                            {t("admin.cancel")}
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}

                        <h3 className={styles.subtitle}>
                            {t("admin.new_game")}
                        </h3>

                        <div className={styles.fields}>
                            <label className={styles.field}>
                                <span>{t("common.name")}</span>
                                <TextField
                                    placeholder={t("admin.season_name")}
                                    value={draftName}
                                    onInput={setDraftName}
                                    min={1}
                                    max={32}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.cooldown_ms")}</span>
                                <TextField
                                    type="number"
                                    placeholder="500"
                                    value={draftCooldown}
                                    onInput={setDraftCooldown}
                                    min={MIN_COOLDOWN_MS}
                                    max={MAX_COOLDOWN_MS}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.width")}</span>
                                <TextField
                                    type="number"
                                    placeholder="100"
                                    value={draftWidth}
                                    onInput={setDraftWidth}
                                    min={MIN_CANVAS_SIDE}
                                    max={MAX_CANVAS_SIDE}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.height")}</span>
                                <TextField
                                    type="number"
                                    placeholder="100"
                                    value={draftHeight}
                                    onInput={setDraftHeight}
                                    min={MIN_CANVAS_SIDE}
                                    max={MAX_CANVAS_SIDE}
                                />
                            </label>
                            {/* The canvas' top-left corner. Left blank the season
                        starts on the origin, which is what every season does -
                        this is here so a test season can start somewhere else,
                        because "the corner is at zero" holding almost always
                        is exactly what let a corner bug hide on the client. */}
                            <label className={styles.field}>
                                <span>{t("admin.corner_x_optional")}</span>
                                <TextField
                                    type="number"
                                    placeholder="0"
                                    value={draftMinX}
                                    onInput={setDraftMinX}
                                    min={-MAX_CANVAS_SIDE}
                                    max={MAX_CANVAS_SIDE}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.corner_y_optional")}</span>
                                <TextField
                                    type="number"
                                    placeholder="0"
                                    value={draftMinY}
                                    onInput={setDraftMinY}
                                    min={-MAX_CANVAS_SIDE}
                                    max={MAX_CANVAS_SIDE}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.starts")}</span>
                                <TextField
                                    type="datetime-local"
                                    placeholder=""
                                    value={draftStart}
                                    onInput={setDraftStart}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("admin.end_optional")}</span>
                                <TextField
                                    type="datetime-local"
                                    placeholder=""
                                    value={draftEnd}
                                    onInput={setDraftEnd}
                                />
                            </label>
                        </div>

                        <h3 className={styles.subtitle}>
                            {t("admin.game_modes")}
                        </h3>
                        <p className={styles.muted}>
                            {t(
                                "admin.for_the_new_season_a_running_game_can_have_one_swi",
                            )}
                        </p>

                        <ModePicker
                            manifests={manifests}
                            selected={draftModes}
                            draft={draftModeFields}
                            disabled={pending !== null}
                            onToggle={(id, on) =>
                                setDraftModes((prev) =>
                                    on
                                        ? [...prev, id]
                                        : prev.filter((entry) => entry !== id),
                                )
                            }
                            onField={(id, field, value) =>
                                setDraftModeFields((prev) => ({
                                    ...prev,
                                    [id]: { ...prev[id], [field]: value },
                                }))
                            }
                        />

                        <div className={styles.actions}>
                            <Button
                                onClick={createGame}
                                disabled={pending !== null || !draftStart}
                            >
                                {pending === "create"
                                    ? t("admin.creating")
                                    : t("admin.schedule_2")}
                            </Button>
                        </div>
                    </section>
                </>
            )}

            <FlaggedPlayers />
        </div>
    );
}
