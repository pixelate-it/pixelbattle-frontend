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
        label: "achievements.first_pixel",
        description: "achievements.place_your_first_pixel",
    },
    hundred: {
        label: "achievements.century",
        description: "achievements.100_pixels_all_time",
    },
    thousand: {
        label: "achievements.thousand",
        description: "achievements.1_000_pixels_all_time",
    },
    "ten-thousand": {
        label: "achievements.ten_thousand",
        description: "achievements.10_000_pixels_all_time",
    },
    "hundred-thousand": {
        label: "achievements.hundred_thousand",
        description: "achievements.100_000_pixels_all_time",
    },
    veteran: {
        label: "achievements.veteran",
        description: "achievements.play_three_seasons",
    },
    "old-guard": {
        label: "achievements.old_guard",
        description: "achievements.play_ten_seasons",
    },
    champion: {
        label: "achievements.season_champion",
        description: "achievements.first_by_pixels_placed_in_a_season",
    },
    podium: {
        label: "achievements.podium",
        description: "achievements.top_three_in_a_season",
    },
    "top-ten": {
        label: "achievements.top_10",
        description: "achievements.top_ten_in_a_season",
    },
    dedication: {
        label: "achievements.dedication",
        description: "achievements.1_000_pixels_in_one_season",
    },
    prolific: {
        label: "achievements.prolific",
        description: "achievements.5_000_pixels_in_one_season",
    },
    survivor: {
        label: "achievements.survivor",
        description:
            "achievements.100_of_your_pixels_lasted_to_the_end_of_a_season",
    },
    landlord: {
        label: "achievements.landlord",
        description:
            "achievements.1_000_of_your_pixels_lasted_to_the_end_of_a_season",
    },
    "early-bird": {
        label: "achievements.early_bird",
        description: "achievements.place_a_pixel_in_a_seasons_first_minutes",
    },
    "last-stand": {
        label: "achievements.last_stand",
        description: "achievements.keep_painting_to_the_very_end_of_a_season",
    },
    marathon: {
        label: "achievements.marathon",
        description:
            "achievements.12_hours_between_your_first_and_last_pixel_of_a_se",
    },
    "team-player": {
        label: "achievements.team_player",
        description: "achievements.play_a_season_for_a_team",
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
