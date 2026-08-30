import { useEffect, useState } from "preact/hooks";
import { Button, Notifications, TextField } from "@components";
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
import { accentColor, dateLocale } from "@utils";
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

function useStatusLabels(): Record<GameStatus, string> {
    const { t } = useTranslation();

    return {
        [GameStatus.Scheduled]: t("запланирована"),
        [GameStatus.Running]: t("идёт"),
        [GameStatus.Ended]: t("завершена"),
        [GameStatus.Cancelled]: t("отменена"),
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
        return <div className={styles.page}>{t("Загрузка...")}</div>;
    }

    if (!isAcademy) {
        return (
            <div className={styles.page}>
                <section className={styles.card}>
                    <h2 className={styles.title}>{t("Доступ закрыт")}</h2>
                    <p className={styles.muted}>
                        {t(
                            "Эта страница доступна участникам академии модерации и выше",
                        )}
                    </p>
                    <Button href="/">{t("Вернуться на главную")}</Button>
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

    const saveSettings = () =>
        run("settings", async () => {
            const updated = await AppFetch.patchGame({
                name: name.trim(),
                cooldown: Number(cooldown),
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
                title: t("Сохранено"),
                message: t("Настройки игры обновлены"),
            });
        });

    const expand = () =>
        run("expand", async () => {
            const updated = await AppFetch.expandCanvas({
                width: Number(width),
                height: Number(height),
                anchor,
            });

            /* The socket broadcast normally gets here first, but the panel
             * must not depend on it - a dropped connection would otherwise
             * leave it showing the pre-expansion size indefinitely. */
            useInfoStore.setState((prev) =>
                prev.info
                    ? { info: { ...prev.info, canvas: updated.canvas } }
                    : prev,
            );

            notify({
                type: "success",
                title: t("Холст расширен"),
                message: t("Новый размер: {{size}}", {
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
                title: t("Игра завершается"),
                message: t("Это займёт несколько секунд"),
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
                    title: t("Неверная дата"),
                    message: t("Проверьте даты начала и конца"),
                });

                return;
            }

            await AppFetch.scheduleGame({
                name: draftName.trim() || undefined,
                cooldown: Number(draftCooldown),
                width: Number(draftWidth),
                height: Number(draftHeight),
                /* Omitted when blank, so the backend's own default of zero is
                 * what a season gets rather than a zero this form invented. */
                minX: draftMinX === "" ? undefined : Number(draftMinX),
                minY: draftMinY === "" ? undefined : Number(draftMinY),
                startsAt,
                endsAt,
                modes: buildModes(manifests, draftModes, draftModeFields),
            });

            setDraftName("");
            loadSchedule();

            notify({
                type: "success",
                title: t("Игра запланирована"),
                message: t("Событие появится в Discord"),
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
                title: reverted ? t("Режим откачен") : t("Режим остановлен"),
                message: reverted
                    ? t("Пикселей возвращено: ") + reverted
                    : released
                      ? t("Пикселей отпущено: ") + released
                      : t("Пиксели остались как есть"),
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
            const updated = await AppFetch.enableMode(id, config);

            useInfoStore.setState((prev) =>
                prev.info
                    ? { info: { ...prev.info, modes: updated.modes ?? [] } }
                    : prev,
            );

            notify({
                type: "success",
                title: t("Режим включён"),
                message: t("Он подхватит холст таким, какой он сейчас"),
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

            const updated = await AppFetch.enableMode(
                id,
                config,
                left && left > 0 ? left : undefined,
            );

            useInfoStore.setState((prev) =>
                prev.info
                    ? { info: { ...prev.info, modes: updated.modes ?? [] } }
                    : prev,
            );

            setEditing(null);

            notify({
                type: "success",
                title: t("Настройки режима сохранены"),
                message: t("Он подхватит холст таким, какой он сейчас"),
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

            for (const mode of requested) {
                const updated = await AppFetch.enableMode(
                    mode.id,
                    mode.config,
                    trialMs,
                );

                useInfoStore.setState((prev) =>
                    prev.info
                        ? { info: { ...prev.info, modes: updated.modes ?? [] } }
                        : prev,
                );
            }

            setLiveModes([]);
            setLiveModeFields({});
            setTrialHours("");

            notify({
                type: "success",
                title: t("Режимы подключены"),
                message: trialMs
                    ? t("Выключатся сами через {{hours}} ч", { hours })
                    : t("Они подхватят холст таким, какой он сейчас"),
            });
        });

    const cancelGame = (game: ScheduledGame) =>
        run(`cancel:${game.id}`, async () => {
            await AppFetch.cancelGame(game.id);
            loadSchedule();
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
    const growsOnly =
        Number(width) >= currentWidth && Number(height) >= currentHeight;
    const grows =
        Number(width) > currentWidth || Number(height) > currentHeight;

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
                <h1 className={styles.title}>{t("Панель управления")}</h1>
                <Button href="/">{t("На холст")}</Button>
            </header>

            {isAdmin && (
            <>
            <section className={styles.card}>
                <h2 className={styles.subtitle}>{t("Текущая игра")}</h2>

                {info ? (
                    <>
                        <dl className={styles.facts}>
                            <div className={styles.fact}>
                                <dt>{t("Статус")}</dt>
                                <dd>{statusLabels[info.status]}</dd>
                            </div>
                            <div className={styles.fact}>
                                <dt>{t("Холст")}</dt>
                                <dd>
                                    {info.canvas.width}x{info.canvas.height}
                                </dd>
                            </div>
                            <div className={styles.fact}>
                                <dt>{t("Онлайн")}</dt>
                                <dd>{info.online}</dd>
                            </div>
                            <div className={styles.fact}>
                                <dt>{t("Начало")}</dt>
                                <dd>{formatDate(info.startsAt)}</dd>
                            </div>
                            <div className={styles.fact}>
                                <dt>{t("Конец")}</dt>
                                <dd>
                                    {info.endsAt
                                        ? formatDate(info.endsAt)
                                        : t("не задан")}
                                </dd>
                            </div>
                        </dl>

                        <div className={styles.fields}>
                            <label className={styles.field}>
                                <span>{t("Название")}</span>
                                <TextField
                                    placeholder={t("Название")}
                                    value={name}
                                    onInput={setName}
                                    min={1}
                                    max={32}
                                />
                            </label>
                            <label className={styles.field}>
                                <span>{t("Кулдаун, мс")}</span>
                                <TextField
                                    type="number"
                                    placeholder="500"
                                    value={cooldown}
                                    onInput={setCooldown}
                                    min={100}
                                    max={60000}
                                />
                            </label>
                        </div>

                        <div className={styles.actions}>
                            <Button
                                onClick={saveSettings}
                                disabled={pending !== null}
                            >
                                {pending === "settings"
                                    ? t("Сохранение...")
                                    : t("Сохранить")}
                            </Button>
                            {info.status === GameStatus.Running && (
                                <Button
                                    type="danger"
                                    onClick={endNow}
                                    disabled={pending !== null}
                                >
                                    {t("Завершить игру")}
                                </Button>
                            )}
                        </div>

                        {info.status === GameStatus.Running && (
                            <>
                                <h3 className={styles.subtitle}>
                                    {t("Режимы сезона")}
                                </h3>
                                <p className={styles.muted}>
                                    {t(
                                        "«Заморозить» — пауза: пиксели остаются за режимом, и включённый снова он продолжит с того же места. «Отпустить» отдаёт пиксели никому: цвета остаются, но продолжить уже не выйдет — режим начнёт заново.",
                                    )}
                                </p>

                                {!info.modes?.length && (
                                    <p className={styles.muted}>
                                        {t("Сезон идёт без режимов.")}
                                    </p>
                                )}

                                <ul className={styles.list}>
                                    {(info.modes ?? []).map((mode) => {
                                        const manifest = manifests.find(
                                            (entry) => entry.id === mode.id,
                                        );
                                        const stopped = !!mode.disabledAt;

                                        return (
                                            <li
                                                key={mode.id}
                                                className={styles.item}
                                            >
                                                <div
                                                    className={styles.itemInfo}
                                                >
                                                    <strong
                                                        style={{
                                                            color:
                                                                accentColor(
                                                                    manifest?.accent,
                                                                ) ?? undefined,
                                                        }}
                                                    >
                                                        {manifest
                                                            ? t(manifest.name)
                                                            : mode.id}
                                                    </strong>
                                                    <span
                                                        className={styles.muted}
                                                    >
                                                        {stopped
                                                            ? t("остановлен")
                                                            : t("работает")}
                                                        {/* A trial switches
                                                            itself off, so the
                                                            deadline is the
                                                            only place it is
                                                            written down. */}
                                                        {!stopped &&
                                                            mode.trialUntil &&
                                                            ` · ${t("до")} ${new Date(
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
                                                                {t("Включить")}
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
                                                                {t("Отпустить")}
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
                                                                    "Заморозить",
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
                                                                {t("Откатить")}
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
                                                                              "Отмена",
                                                                          )
                                                                        : t(
                                                                              "Настроить",
                                                                          )}
                                                                </Button>
                                                            )}
                                                        </div>
                                                    )}

                                                {manifest &&
                                                    editing === mode.id && (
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
                                                                    "Режим подхватит холст таким, какой он сейчас, уже с новыми настройками. Пустое поле означает значение по умолчанию.",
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
                                                                              "Сохранение...",
                                                                          )
                                                                        : t(
                                                                              "Сохранить настройки",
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
                                                    mode.id === manifest.id,
                                            ),
                                    );

                                    if (!available.length) return null;

                                    return (
                                        <>
                                            <h3 className={styles.subtitle}>
                                                {t("Подключить режим")}
                                            </h3>
                                            <p className={styles.muted}>
                                                {t(
                                                    "Режим подхватит холст таким, какой он сейчас — как после перезапуска сервера. Правила при этом меняются под всеми, кто играет.",
                                                )}
                                            </p>

                                            <ModePicker
                                                manifests={available}
                                                selected={liveModes}
                                                draft={liveModeFields}
                                                disabled={pending !== null}
                                                onToggle={(id, on) =>
                                                    setLiveModes((prev) =>
                                                        on
                                                            ? [...prev, id]
                                                            : prev.filter(
                                                                  (entry) =>
                                                                      entry !==
                                                                      id,
                                                              ),
                                                    )
                                                }
                                                onField={(id, field, value) =>
                                                    setLiveModeFields(
                                                        (prev) => ({
                                                            ...prev,
                                                            [id]: {
                                                                ...prev[id],
                                                                [field]: value,
                                                            },
                                                        }),
                                                    )
                                                }
                                            />

                                            <div className={styles.fields}>
                                                <label className={styles.field}>
                                                    <span>
                                                        {t(
                                                            "Пробное окно, ч (пусто — бессрочно)",
                                                        )}
                                                    </span>
                                                    <TextField
                                                        type="number"
                                                        placeholder="2"
                                                        value={trialHours}
                                                        onInput={setTrialHours}
                                                        min={0.02}
                                                        max={168}
                                                    />
                                                </label>
                                            </div>

                                            <div className={styles.actions}>
                                                <Button
                                                    onClick={addModes}
                                                    disabled={
                                                        pending !== null ||
                                                        !liveModes.length
                                                    }
                                                >
                                                    {pending === "modes:add"
                                                        ? t("Подключение...")
                                                        : t("Подключить")}
                                                </Button>
                                            </div>
                                        </>
                                    );
                                })()}
                            </>
                        )}
                    </>
                ) : (
                    <p className={styles.muted}>{t("Загрузка...")}</p>
                )}
            </section>

            <section className={styles.card}>
                <h2 className={styles.subtitle}>{t("Расширение холста")}</h2>
                <p className={styles.muted}>
                    {t(
                        "Холст можно только увеличивать. Существующий рисунок останется на месте, выбранном якорем.",
                    )}
                </p>

                <div className={styles.fields}>
                    <label className={styles.field}>
                        <span>{t("Ширина")}</span>
                        <TextField
                            type="number"
                            placeholder="100"
                            value={width}
                            onInput={setWidth}
                            min={currentWidth}
                            max={4096}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Высота")}</span>
                        <TextField
                            type="number"
                            placeholder="100"
                            value={height}
                            onInput={setHeight}
                            min={currentHeight}
                            max={4096}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Якорь")}</span>
                        <select
                            className={styles.select}
                            value={anchor}
                            onChange={(event) =>
                                setAnchor(
                                    event.currentTarget.value as CanvasAnchor,
                                )
                            }
                        >
                            {CANVAS_ANCHORS.map((value) => (
                                <option key={value} value={value}>
                                    {
                                        {
                                            "top-left": t("сверху слева"),
                                            "top-right": t("сверху справа"),
                                            "bottom-left": t("снизу слева"),
                                            "bottom-right": t("снизу справа"),
                                            center: t("по центру"),
                                        }[value]
                                    }
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                {!growsOnly && (
                    <p className={styles.error}>
                        {t("Новый размер должен быть больше текущего")}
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
                            ? t("Расширение...")
                            : t("Расширить")}
                    </Button>
                </div>
            </section>

            <section className={styles.card}>
                <h2 className={styles.subtitle}>{t("Расписание")}</h2>

                {schedule === null ? (
                    <p className={styles.muted}>{t("Загрузка...")}</p>
                ) : schedule.length === 0 ? (
                    <p className={styles.muted}>
                        {t("Нет запланированных игр")}
                    </p>
                ) : (
                    <ul className={styles.list}>
                        {schedule.map((game) => (
                            <li key={game.id} className={styles.item}>
                                <div className={styles.itemInfo}>
                                    <strong>{game.name}</strong>
                                    <span className={styles.muted}>
                                        {formatDate(game.startsAt)} ·{" "}
                                        {game.canvas.width}x{game.canvas.height}{" "}
                                        · {game.cooldown}
                                        {t("мс")}
                                    </span>
                                </div>
                                <Button
                                    type="danger"
                                    onClick={() => cancelGame(game)}
                                    disabled={pending !== null}
                                >
                                    {t("Отменить")}
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}

                <h3 className={styles.subtitle}>{t("Новая игра")}</h3>

                <div className={styles.fields}>
                    <label className={styles.field}>
                        <span>{t("Название")}</span>
                        <TextField
                            placeholder={t("Название сезона")}
                            value={draftName}
                            onInput={setDraftName}
                            min={1}
                            max={32}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Кулдаун, мс")}</span>
                        <TextField
                            type="number"
                            placeholder="500"
                            value={draftCooldown}
                            onInput={setDraftCooldown}
                            min={100}
                            max={60000}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Ширина")}</span>
                        <TextField
                            type="number"
                            placeholder="100"
                            value={draftWidth}
                            onInput={setDraftWidth}
                            min={8}
                            max={4096}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Высота")}</span>
                        <TextField
                            type="number"
                            placeholder="100"
                            value={draftHeight}
                            onInput={setDraftHeight}
                            min={8}
                            max={4096}
                        />
                    </label>
                    {/* The canvas' top-left corner. Left blank the season
                        starts on the origin, which is what every season does -
                        this is here so a test season can start somewhere else,
                        because "the corner is at zero" holding almost always
                        is exactly what let a corner bug hide on the client. */}
                    <label className={styles.field}>
                        <span>{t("Угол X (необязательно)")}</span>
                        <TextField
                            type="number"
                            placeholder="0"
                            value={draftMinX}
                            onInput={setDraftMinX}
                            min={-4096}
                            max={4096}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Угол Y (необязательно)")}</span>
                        <TextField
                            type="number"
                            placeholder="0"
                            value={draftMinY}
                            onInput={setDraftMinY}
                            min={-4096}
                            max={4096}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Начало")}</span>
                        <TextField
                            type="datetime-local"
                            placeholder=""
                            value={draftStart}
                            onInput={setDraftStart}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{t("Конец (необязательно)")}</span>
                        <TextField
                            type="datetime-local"
                            placeholder=""
                            value={draftEnd}
                            onInput={setDraftEnd}
                        />
                    </label>
                </div>

                <h3 className={styles.subtitle}>{t("Режимы")}</h3>
                <p className={styles.muted}>
                    {t(
                        "Набор для нового сезона. Идущей игре режим можно включить отдельно — ниже, в карточке текущего сезона.",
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
                            ? t("Создание...")
                            : t("Запланировать")}
                    </Button>
                </div>
            </section>
            </>
            )}

            <FlaggedPlayers />
        </div>
    );
}
