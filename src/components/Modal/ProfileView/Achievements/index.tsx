import type { Achievement } from "@interfaces";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/**
 * Label and hover text per achievement.
 *
 * Keyed by the identifier the API sends rather than by bit position - the bit
 * order is a persisted format on the server, and a client-side copy of it would
 * drift the moment a flag is appended.
 *
 * The description is where the actual threshold lives, so a player can tell
 * "Усердие" from "Плодовитый" without guessing.
 */
const LABELS: Record<Achievement, { label: string; description: string }> = {
    "first-pixel": {
        label: "Первый пиксель",
        description: "Поставить свой первый пиксель",
    },
    hundred: { label: "Сотня", description: "100 пикселей за всё время" },
    thousand: { label: "Тысяча", description: "1000 пикселей за всё время" },
    "ten-thousand": {
        label: "Десять тысяч",
        description: "10 000 пикселей за всё время",
    },
    "hundred-thousand": {
        label: "Сто тысяч",
        description: "100 000 пикселей за всё время",
    },
    veteran: { label: "Ветеран", description: "Сыграть в трёх сезонах" },
    "old-guard": {
        label: "Старая гвардия",
        description: "Сыграть в десяти сезонах",
    },
    champion: {
        label: "Чемпион сезона",
        description: "Первое место по числу пикселей за сезон",
    },
    podium: { label: "Пьедестал", description: "Тройка лучших за сезон" },
    "top-ten": { label: "Топ-10", description: "Десятка лучших за сезон" },
    dedication: {
        label: "Усердие",
        description: "1000 пикселей за один сезон",
    },
    prolific: {
        label: "Плодовитый",
        description: "5000 пикселей за один сезон",
    },
    survivor: {
        label: "Уцелевший",
        description: "100 ваших пикселей дожили до конца сезона",
    },
    landlord: {
        label: "Землевладелец",
        description: "1000 ваших пикселей дожили до конца сезона",
    },
    "early-bird": {
        label: "Ранняя пташка",
        description: "Успеть поставить пиксель в первые минуты сезона",
    },
    "last-stand": {
        label: "Последний рубеж",
        description: "Рисовать до самого конца сезона",
    },
    marathon: {
        label: "Марафон",
        description: "12 часов между первым и последним пикселем сезона",
    },
    "team-player": {
        label: "Командный игрок",
        description: "Отыграть сезон за команду",
    },
};

interface AchievementsProps {
    achievements: Achievement[];
}

export function Achievements({ achievements }: AchievementsProps) {
    const { t } = useTranslation();

    if (!achievements.length) return null;

    return (
        <div className={styles.list}>
            {achievements.map((achievement) => {
                /* An identifier this build has no label for is one the server
                 * gained after it shipped - show the raw name rather than an
                 * empty chip, so a new achievement is visible immediately. */
                const known = LABELS[achievement];

                return (
                    <span
                        key={achievement}
                        className={styles.chip}
                        title={known ? t(known.description) : achievement}
                    >
                        {known ? t(known.label) : achievement}
                    </span>
                );
            })}
        </div>
    );
}
