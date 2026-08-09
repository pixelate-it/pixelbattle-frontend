import { useEffect, useState } from "preact/hooks";
import { AppFetch } from "@classes";
import { Button } from "@components";
import {
    useInfoStore,
    useModesStore,
    useNotificationsStore,
    useProfileStore,
} from "@stores";
import { UserRole } from "@interfaces";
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
    const [reverting, setReverting] = useState(false);
    const { t } = useTranslation();

    const user = useProfileStore((state) => state.user);
    const notify = useNotificationsStore((state) => state.addNotification);

    /* Only a moderator, and only while the mode is actually running - there is
     * nothing to stop otherwise, and the endpoint would refuse anyway. */
    const canRevert =
        !!user &&
        user.role >= UserRole.Moderator &&
        !!modes.find(id) &&
        !reverting;

    const revert = async () => {
        setReverting(true);

        try {
            const { released } = await AppFetch.disableMode(id, "revert");

            /* The card is about a mode that has just been switched off, so the
               list it was read from has to catch up - otherwise the button
               stays offering to stop something that is already stopped. */
            useInfoStore
                .getState()
                .fetchInfo(true)
                .catch(() => {});

            notify({
                type: "success",
                title: t("Режим откачен"),
                message: released
                    ? t("Пикселей отпущено: ") + released
                    : t("Холст восстановлен, насколько хватило записи"),
            });
        } catch {
            /* AppFetch already reported it. */
        } finally {
            setReverting(false);
        }
    };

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

            {canRevert && (
                <>
                    <p className={styles.note}>
                        {t(
                            "Откат остановит режим и вернёт то, что он закрасил — настолько далеко, насколько хватает записи. Всё, до чего откат не дотянулся, останется на холсте ничьим.",
                        )}
                    </p>
                    <Button type="danger" onClick={revert}>
                        {t("Откатить режим")}
                    </Button>
                </>
            )}
        </div>
    );
}
