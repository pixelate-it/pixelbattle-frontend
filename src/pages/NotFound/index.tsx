import { useLocation } from "preact-iso/router";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

export function NotFound() {
    const { t } = useTranslation();
    const { route } = useLocation();

    return (
        <div className={styles.container}>
            <section className={styles.wrapper}>
                <h1 className={styles.title}>{t("not_found.page_not_found")}</h1>
                <p className={styles.message}>
                    {t("not_found.you_may_have_followed_a_broken_link")}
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
                    {t("common.back_to_home")}
                </a>
            </section>
        </div>
    );
}
