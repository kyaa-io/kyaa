import { FanTag } from "@/components/fan-ui/fan-tag";
import type { AppLocale } from "@/i18n/locales";
import type { FanRankBadge } from "../domain/types";
import { rankingsText } from "./rankings-copy";
import styles from "./rankings.module.css";

const icon = (name: "weekly" | "streak" | "monthly") => <img src={`/images/rank-badges/${name}.png`} width={16} height={16} alt="" />;

/** Settlement badges beside a fan's name: last week's TOP 3 (or the running weeks in a row) and the fan of the month that just ended. */
export function FanRankBadges({ badge, locale }: { badge: FanRankBadge; locale: AppLocale }) {
  const streak = badge.lastWeekRank !== null && badge.weekStreak >= 2;
  if (badge.lastWeekRank === null && !badge.monthBest) return null;
  return (
    <span className={styles.badges}>
      {badge.lastWeekRank !== null ? <FanTag tone="fan" icon={icon(streak ? "streak" : "weekly")}>{rankingsText(locale, streak ? "rkBadgeStreak" : "rkBadgeWeek", [badge.weekStreak])}</FanTag> : null}
      {badge.monthBest ? <FanTag tone="fan" icon={icon("monthly")}>{rankingsText(locale, "rkBadgeMonth")}</FanTag> : null}
    </span>
  );
}
