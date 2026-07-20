import type { PixelInfo } from "@interfaces";
import { useTranslation } from "@hooks";
import { config } from "@config";
import styles from "./index.module.css";

export function Info({ info }: { info: PixelInfo | null | "loading" }) {
    const { t } = useTranslation();

    if (info === null) {
        return (
            <div className={[styles.wrapper, styles.empty].join(" ")}>
                {t("Пусто")}
            </div>
        );
    }

    if (info === "loading") {
        return (
            <div
                className={styles.wrapper}
                style={{
                    opacity: info ? 1 : 0
                }}
            >
                {t("Загрузка...")}
            </div>
        );
    }

    const author = info.author;

    return (
        <div className={styles.wrapper}>
            <p className={styles.info}>
                <strong
                    className={styles.author}
                    style={{
                        "--color": author
                            ? config.roleColors[author.role]
                            : null
                    }}
                >
                    {author?.username ?? t("Без автора")}
                </strong>
                {info.tag && (
                    <span className={styles.tag}>{info.tag.name}</span>
                )}
            </p>
        </div>
    );
}
