import type { SeasonBehavior } from "@interfaces";
import { useTranslation } from "@hooks";
import styles from "./index.module.css";

interface BehaviorFlagsProps {
    behavior: SeasonBehavior;
}

/**
 * The one thing a moderator should actually read off `season.behavior` -
 * the two calibrated flags, not the raw numbers behind them (see
 * `SeasonBehavior`'s own doc comment on why `colorEntropy` and
 * `trajectoryCorrelation` aren't rendered at all). Present only when the
 * backend sent `behavior` in the first place, which already means the
 * viewer is Moderator+ - nothing here re-checks a role.
 *
 * Silent when neither flag is set: a season row that was checked and came
 * back clean has nothing to show for it, the same way `Stats` only renders
 * `endedAt` when there is one.
 */
export function BehaviorFlags({ behavior }: BehaviorFlagsProps) {
    const { t } = useTranslation();
    const { flags } = behavior;

    if (!flags.highReclaimRate && !flags.lowRunRate) return null;

    const reasons = [
        flags.highReclaimRate &&
            t("Часто забирает пиксели обратно ({{count}} раз)", {
                count: String(behavior.reclaimCount),
            }),
        flags.lowRunRate &&
            t("Почти не повторяет цвет ({{count}} разных)", {
                count: String(behavior.distinctColors),
            }),
    ].filter((reason): reason is string => reason !== false);

    return (
        <span className={styles.flag} title={reasons.join(" · ")}>
            ⚠
        </span>
    );
}
