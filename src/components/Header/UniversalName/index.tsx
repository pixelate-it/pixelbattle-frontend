import { useLocation } from "wouter-preact";
import { Dropdown, Icon, Parameter, type IconProps } from "@components";
import { useInfoStore, usePlaceStore } from "@stores";
import { useTranslation } from "@hooks";
import { config } from "@config";
import styles from "./index.module.css";

export function UniversalName() {
    const [location] = useLocation();
    const info = useInfoStore();
    const place = usePlaceStore();
    const { t } = useTranslation();

    const isActive = location === "/" && info.info && place.image;

    return (
        <Dropdown
            name={
                <div className={styles.name_wrapper} title={t("Об игре")}>
                    <h1 className={styles.name}>
                        {isActive ? info.info!.name : "Pixel Battle"}
                    </h1>
                    {isActive && (
                        <div title={t("Онлайн")} className={styles.online}>
                            <div className={styles.online_icon} />
                            {info.info!.online.toString()}
                        </div>
                    )}
                </div>
            }
            className={styles.wrapper}
        >
            {isActive && (
                <div className={styles.params}>
                    <Parameter
                        label={t("Кулдаун")}
                        value={info.info!.cooldown + t("мс")}
                    />
                    <Parameter
                        label={t("Размер")}
                        value={place.image!.size.x + "x" + place.image!.size.y}
                    />
                    {/* <Parameter
                        label="Онлайн"
                        value={info.info!.online.toString()}
                    /> */}
                </div>
            )}
            <div className={styles.icons}>
                {Object.entries(config.media).map(([name, [href, title]]) => (
                    <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        key={name}
                        title={t(title)}
                    >
                        <Icon
                            icon={name as IconProps["icon"]}
                            size={35}
                            viewBoxSize={256}
                        />
                    </a>
                ))}
            </div>
        </Dropdown>
    );
}
