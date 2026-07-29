import { useEffect } from "preact/hooks";
import { Button, WindowBox } from "@components";
import { useTranslation } from "@hooks";
import { useInfoStore, useTimeTravelStore } from "@stores";
import { dateLocale } from "@utils";
import styles from "./index.module.css";

interface HistoryProps {
    opened?: boolean;
    onToggle?: (opened: boolean) => void;
}

/** How many steps the slider offers across the season. */
const STEPS = 1000;

export function History({ opened, onToggle }: HistoryProps) {
    const { t, locale } = useTranslation();
    const info = useInfoStore((state) => state.info);

    const travel = useTimeTravelStore();

    /* The season's own span is the timeline: startedAt to now for a running
     * season, to endedAt for a finished one. */
    const from = info?.startedAt ?? info?.startsAt ?? 0;
    const to = info?.endedAt ?? Date.now();

    // Leaving the panel returns the canvas to the present.
    useEffect(() => {
        if (!opened && travel.active) void travel.close();
    }, [opened]);

    /* Nothing to scrub before a season has actually begun. */
    if (!info || !from) {
        return (
            <WindowBox title={t("История")} onToggle={onToggle}>
                <p className={styles.hint}>{t("Сезон ещё не начался")}</p>
            </WindowBox>
        );
    }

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

    return (
        <WindowBox title={t("История")} onToggle={onToggle}>
            <div className={styles.wrapper}>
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

                        /* Dragging to the very end means "the present", which
                         * is the live canvas rather than a rendered frame. */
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
                    <span>{travel.active ? stamp(to) : t("Сейчас")}</span>
                </div>

                {travel.error && (
                    <p className={styles.error}>{t("Не удалось загрузить")}</p>
                )}

                {travel.active && (
                    <>
                        {/* Live pixels are dropped while this is open, so say
                            so rather than let the canvas look frozen. */}
                        <p className={styles.hint}>
                            {t("Новые пиксели не показываются")}
                        </p>
                        <Button onClick={() => void travel.close()} full>
                            {t("Вернуться в настоящее")}
                        </Button>
                    </>
                )}
            </div>
        </WindowBox>
    );
}
