import { useLocation } from "preact-iso/router";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

export function NotFound() {
    const { t } = useTranslation();
    const { route } = useLocation();

    return (
        <div className={styles.container}>
            <section className={styles.wrapper}>
                <h1 className={styles.title}>{t("Страница не найдена")}</h1>
                <p className={styles.message}>
                    {t("Возможно вы перешли по неправильному адресу")}
                </p>
                <a
                    href="/"
                    className={styles.link}
                    onClick={(event) => {
                        event.preventDefault();
                        // replace so the 404 page isn't left in browser history
                        route("/", true);
                    }}
                >
                    {t("Вернуться на главную")}
                </a>
            </section>
        </div>
    );
}
