import { useEffect, useRef, useState } from "preact/hooks";
import { clamp } from "es-toolkit";
import { Button, Checkbox, Icon, WindowBox } from "@components";
import { useTranslation } from "@hooks";
import {
    clearHistoryUrl,
    useHeatmapStore,
    useInfoStore,
    usePickerStore,
    useTimeTravelStore,
} from "@stores";
import { dateLocale, readHistoryParam } from "@utils";
import styles from "./index.module.css";

interface UtilitiesProps {
    opened?: boolean;
    onToggle?: (opened: boolean) => void;
}

/** How many steps the slider offers across the season. */
const STEPS = 1000;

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
    const picker = usePickerStore();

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

    /* Leaving the panel returns the canvas to the present. Compared against
     * the previous value rather than tested outright, so the first render -
     * where nothing has been opened yet - cannot close a restored view before
     * it has even drawn. */
    const wasOpened = useRef(opened);

    useEffect(() => {
        if (wasOpened.current && !opened && travel.active) void travel.close();

        wasOpened.current = opened;
    }, [opened]);

    const span = Math.max(to - from, 1);
    const position = travel.active
        ? Math.round(((travel.at - from) / span) * STEPS)
        : STEPS;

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
            title={t("Утилиты")}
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
                                ? t("Недоступно при просмотре истории")
                                : undefined
                        }
                    >
                        <Icon icon="heat" />
                        {t("Тепловая карта")}
                    </span>
                </Checkbox>

                <Checkbox
                    name="utility-lock"
                    syncValue={picker.isEnabled.lock}
                    onChange={() => picker.toggle("lock")}
                >
                    <span className={styles.toggle}>
                        <Icon icon="lock" />
                        {t("Закрепить позицию холста")}
                    </span>
                </Checkbox>

                <hr className={styles.divider} />

                <span className={styles.section}>{t("История")}</span>

                {!started ? (
                    <p className={styles.hint}>{t("Сезон ещё не начался")}</p>
                ) : (
                    <>
                        <output className={styles.readout}>
                            {travel.active ? stamp(travel.at) : t("Сейчас")}
                            {travel.isLoading && (
                                <span className={styles.loading}>…</span>
                            )}
                        </output>

                        <input
                            type="range"
                            className={styles.slider}
                            min={0}
                            max={STEPS}
                            value={position}
                            aria-label={t("История")}
                            onInput={(event) => {
                                const step = Number(event.currentTarget.value);
                                const at = from + (span * step) / STEPS;

                                /* Dragging to the very end means "the
                                 * present", which is the live canvas rather
                                 * than a rendered frame. */
                                if (step >= STEPS) {
                                    void travel.close();
                                    return;
                                }

                                if (!travel.active) travel.open(from, to);
                                travel.seek(at);
                            }}
                        />

                        <div className={styles.ends}>
                            <span>{stamp(from)}</span>
                            <span>
                                {travel.active ? stamp(to) : t("Сейчас")}
                            </span>
                        </div>

                        {travel.error && (
                            <p className={styles.error}>
                                {t("Не удалось загрузить")}
                            </p>
                        )}

                        {travel.active && (
                            <>
                                {/* Live pixels are dropped while this is open,
                                    so say so rather than let the canvas look
                                    frozen. */}
                                <p className={styles.hint}>
                                    {t("Новые пиксели не показываются")}
                                </p>
                                <Button
                                    onClick={() => void travel.close()}
                                    full
                                >
                                    {t("Вернуться в настоящее")}
                                </Button>
                            </>
                        )}
                    </>
                )}
            </div>
        </WindowBox>
    );
}
