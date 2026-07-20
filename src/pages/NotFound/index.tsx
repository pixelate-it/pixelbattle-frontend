import { Link } from "wouter-preact";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

export function NotFound() {
    const { t } = useTranslation();

    return (
        <div className={styles.container}>
            <section className={styles.wrapper}>
                <h1 className={styles.title}>{t("Страница не найдена")}</h1>
                <p className={styles.message}>
                    {t("Возможно вы перешли по неправильному адресу")}
                </p>
                <Link to="/" replace className={styles.link}>
                    {t("Вернуться на главную")}
                </Link>
            </section>
        </div>
    );
}
