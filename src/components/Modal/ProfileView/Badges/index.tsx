import { useState } from "preact/hooks";
import { badges as badgeFlags, type BadgeIdentifier } from "@shared";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

/* Artwork is dropped in at public/images/badges/<lowercased id>.svg. Until a
 * file exists the chip falls back to its label, so adding a badge to the
 * bitfield never renders a broken image. */
const iconUrl = (badge: BadgeIdentifier) =>
    `/images/badges/${badge.toLowerCase()}.svg`;

const LABELS: Record<BadgeIdentifier, string> = {
    DEVELOPER: "profile.developer",
    MODERATOR: "profile.moderator",
    SPONSOR: "profile.sponsor",
    ACTIVE: "profile.active_player",
};

interface BadgesProps {
    /** The raw bitfield as the API sends it. */
    badges: number | string;
}

export function Badges({ badges }: BadgesProps) {
    const { t } = useTranslation();
    const [missingArt, setMissingArt] = useState<Set<string>>(new Set());

    // Decoded with the same flag set the backend encodes with (@shared), so
    // the bit-to-name mapping can't drift between the two.
    const owned = badgeFlags.decode(String(badges ?? 0));

    if (!owned.length) return null;

    return (
        <div className={styles.badges}>
            {owned.map((badge) => {
                const label = t(LABELS[badge]);
                const hasArt = !missingArt.has(badge);

                return (
                    <span key={badge} className={styles.badge} title={label}>
                        {hasArt ? (
                            <img
                                className={styles.icon}
                                src={iconUrl(badge)}
                                alt={label}
                                onError={() =>
                                    setMissingArt((prev) =>
                                        new Set(prev).add(badge),
                                    )
                                }
                            />
                        ) : (
                            <span className={styles.label}>{label}</span>
                        )}
                    </span>
                );
            })}
        </div>
    );
}
