import { useEffect, useState } from "preact/hooks";
import { useModesStore } from "@stores";
import { useDocumentTitle, useTranslation } from "@hooks";
import { accentColor } from "@utils";
import styles from "./index.module.css";

interface ModeViewProps {
    /** The mode this pixel belongs to, as `GET /pixel` named it. */
    id: string;
    /** Fallbacks from the pixel itself, so something shows before the fetch. */
    name: string;
    accent: number;
}

/**
 * What a player gets when they open the "profile" behind a pixel a game mode
 * painted.
 *
 * There is no profile: a mode is not a player, and sending someone to an empty
 * one told them nothing about a purple pixel spreading across their drawing.
 * The description is the answer they were actually after - it is written for
 * players and is the same text the mode is announced with.
 *
 * The name and colour come from the pixel so the card is right immediately;
 * the description needs the manifest list, which is one request and cached by
 * the server.
 */
export function ModeView({ id, name, accent }: ModeViewProps) {
    const modes = useModesStore();
    const manifest = modes.manifest(id);
    const [loading, setLoading] = useState(!manifest);
    const { t } = useTranslation();

    useDocumentTitle(t(name));

    /* Through the store rather than straight at the API: the header names the
     * season's modes off the same list, and the two asking separately was two
     * requests for one answer that does not change. */
    useEffect(() => {
        let cancelled = false;

        modes.fetchManifests().finally(() => !cancelled && setLoading(false));

        return () => {
            cancelled = true;
        };
    }, [id]);

    const color = accentColor(manifest?.accent ?? accent);

    return (
        <div className={styles.wrapper} style={{ "--accent": color }}>
            <div className={styles.header}>
                <span className={styles.swatch} />
                <div>
                    <div className={styles.name}>
                        {t(manifest?.name ?? name)}
                    </div>
                    <div className={styles.kind}>{t("режим сезона")}</div>
                </div>
            </div>

            <p className={styles.description}>
                {manifest
                    ? t(manifest.description)
                    : loading
                      ? t("Загрузка...")
                      : t(
                            "Этот пиксель поставил игровой режим, а не игрок. Описание недоступно.",
                        )}
            </p>

            <p className={styles.note}>
                {t(
                    "Пиксели режима не принадлежат никому из игроков и не идут в статистику. Их можно закрашивать как обычные.",
                )}
            </p>
        </div>
    );
}
