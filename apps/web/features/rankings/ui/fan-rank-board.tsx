"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDisclosure } from "@/components/fan-ui/fan-collapsible";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { groupMembersCopy } from "@/features/groups/ui/group-members-copy";
import type { AppLocale } from "@/i18n/locales";
import { FAN_RANK_BRANCHES, pageRankingSchema, type PageRanking, type FanRankBranch } from "../domain/types";
import { FanRankingList } from "./rankings-content";
import { rankingsText, type RankingsCopyKey } from "./rankings-copy";
import { useRankingResource } from "./use-ranking-resource";
import styles from "./fan-rank-board.module.css";

const parse = (value: unknown) => pageRankingSchema.parse(value);
const BRANCH_KEY: Record<FanRankBranch, RankingsCopyKey> = {
  attendance: "rkBranchAttendance", community: "rkBranchCommunity", proof: "rkBranchProof", sharing: "rkBranchSharing", participation: "rkBranchParticipation",
};

/** 11. 28. 18:00 — the feed's date form, in Seoul time. */
function asOfText(locale: AppLocale, computedAt: string | null) {
  const date = computedAt ? new Date(computedAt) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return rankingsText(locale, "rkUpdatedAt", [`${part("month")}. ${part("day")}. ${part("hour")}:${part("minute")}`]);
}

/** My place: the rank among the fans of this page, the points to the fan just above, and my rank inside each branch (a branch I did nothing in is left out). */
function MyCard({ locale, me, total }: { locale: AppLocale; me: NonNullable<PageRanking["me"]>; total: number }) {
  const branches = FAN_RANK_BRANCHES.filter((branch) => me.ranks?.[branch] !== undefined);
  return (
    <FanSurface className={styles.mine} aria-label={rankingsText(locale, "rkMyRank")}>
      <FanText role="meta">{rankingsText(locale, "rkMyRank")}</FanText>
      <FanText role="item" as="p">{rankingsText(locale, "rkOfTotal", [total.toLocaleString(locale), me.rank.toLocaleString(locale)])} · {rankingsText(locale, "rkScorePoints", [me.score.toLocaleString(locale)])}</FanText>
      {me.above && me.above.gap > 0 ? <FanText role="body" as="p">{rankingsText(locale, "rkMyGap", [me.above.nickname, me.above.gap.toLocaleString(locale)])}</FanText> : null}
      {branches.length > 0 ? (
        <FanDisclosure label={rankingsText(locale, "rkMyBranches")}>
          <ul className={styles.branches}>
            {branches.map((branch) => (
              <li key={branch} data-row="branch-rank"><FanText role="meta">{rankingsText(locale, BRANCH_KEY[branch])}</FanText><FanText role="item">{rankingsText(locale, "rkRank", [me.ranks?.[branch]])}</FanText></li>
            ))}
          </ul>
        </FanDisclosure>
      ) : null}
    </FanSurface>
  );
}

/** The ready state of the board: the week line, my place, then the fans with their settlement badges. */
export function FanRankBoardView({ locale, slug, ranking }: { locale: AppLocale; slug: string; ranking: PageRanking }) {
  const asOf = asOfText(locale, ranking.computedAt);
  return (
    <div className={styles.board}>
      <FanText role="meta" as="p" className={styles.week}>{rankingsText(locale, "rkRecent7")}{asOf ? ` · ${asOf}` : ""}</FanText>
      {ranking.me ? <MyCard locale={locale} me={ranking.me} total={ranking.total ?? ranking.rows.length} /> : null}
      <div className={styles.list}><FanRankingList locale={locale} ranking={ranking} slug={slug} pinned={false} /></div>
    </div>
  );
}

/** A page's 덕질 ranking: the last seven days, five branches added up, my place first, then the fans with their settlement badges. */
export function FanRankBoard({ locale, slug }: { locale: AppLocale; slug: string }) {
  const resource = useRankingResource(`/api/pages/${encodeURIComponent(slug)}/rankings?metric=dukjil&period=week`, parse);
  const copy = groupMembersCopy(locale);
  if (resource.state.status === "loading") return <FanSkeletonRows rows={6} variant="member" />;
  if (resource.state.status === "error") {
    return <div className={styles.state} role="alert"><p>{rankingsText(locale, "rkError")}</p><FanAction onClick={resource.retry}>{rankingsText(locale, "rkRetry")}</FanAction></div>;
  }
  const ranking = resource.state.data;
  if (ranking.available === false) return <div className={styles.state} role="status"><p>{copy.threshold}</p></div>;
  return <FanRankBoardView locale={locale} slug={slug} ranking={ranking} />;
}
