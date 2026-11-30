"use client";

import { useState, type MouseEvent } from "react";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { useTodayReadings } from "./use-today-readings";
import { GameStatusChip } from "./game-status-chip";
import { HomeBanner } from "./home-banner";
import { WeeklyRankings } from "./weekly-rankings";
import { AffinityBadge } from "@/features/chemi/ui/affinity-badge";
import { getGrowthCopy } from "./growth/copy";
import { EARN, entries, typePath } from "./contents";
import { ChemiGrowth } from "./growth/growth";
import { CreatorChoiceDialog, type CreatorChoiceLabels } from "@/features/chemi/ui/reading-creator-picker";
import { choiceContentOf, type ChoiceContent } from "@/features/chemi/ui/creator-choice";
import styles from "./home.module.css";

export type HomeCopy =
  typeof import("@/features/chemi/i18n/locales/ko/chemi.json").home;

export function ChemiHome({
  copy,
  locale,
  growth,
  preview,
  christmas = preview,
  seasonalTitle,
  weeklyRankings,
  matchAvailable = false,
  choiceLabels,
}: {
  copy: HomeCopy;
  locale: string;
  growth: boolean;
  preview: boolean;
  christmas?: boolean;
  seasonalTitle?: string;
  weeklyRankings: boolean;
  matchAvailable?: boolean;
  choiceLabels?: CreatorChoiceLabels;
}) {
  // 풀이 줄·배너를 누르면 다른 화면으로 가지 않고 이 목록 위에서 최애를 고른다(모달 / 390 바닥 시트).
  const [choosing, setChoosing] = useState<ChoiceContent | null>(null);
  const [category, setCategory] = useState("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const readings = useTodayReadings();
  const activities = entries.map(([id, type, path]) => ({
    id,
    type,
    href: type === "readings" || matchAvailable ? `${path}?locale=${locale}` : null,
  }));
  // 4글자 궁합은 배너 없는 목록 전용 콘텐츠다(친밀 EXP 없음).
  const listed = [...activities, { id: "type" as const, type: "readings" as const, href: `${typePath}?locale=${locale}` }];
  function pickFirst(event: MouseEvent<HTMLAnchorElement>, href: string | null) {
    const content = choiceContentOf(href);
    if (!content || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    setChoosing(content);
  }
  if (growth)
    return <ChemiGrowth locale={locale} home={copy} matchAvailable={matchAvailable} />;
  return (
    <div className={styles.home} data-ranked={weeklyRankings} data-chemi-hide-dm="">
      <HomeBanner copy={copy} seasonalTitle={seasonalTitle} activities={[
        ...activities,
        ...(christmas ? [{ id: "christmas" as const, type: "readings" as const, href: `/chemi/christmas?locale=${locale}` }] : []),
        ...(seasonalTitle ? [{ id: "newyear" as const, type: "readings" as const, href: `/chemi/newyear?locale=${locale}` }] : []),
      ]} index={activeIndex} setIndex={setActiveIndex} onChoose={setChoosing} />
      {weeklyRankings && <WeeklyRankings copy={copy} locale={locale} matchAvailable={matchAvailable} />}
      <section>
        <FanTabs
          variant="chip"
          label={copy.filter}
          current={category}
          items={(["all", "readings", "games"] as const).map((key) => ({
            key,
            label: copy[key],
            onSelect: () => setCategory(key),
          }))}
        />
        <div className={styles.list}>
          {listed
            .filter(({ type, href }) => (preview || href) && (category === "all" || category === type))
            .map(({ id, href }) => {
              const active = activities[activeIndex]?.id === id;
              const earn = id === "type" ? null : EARN[id];
              const saved = earn && readings?.find(row => row.content === earn[0] && row.kind === (id === "saju" ? "first" : "daily"));
              const destination = saved && href ? href + "&" + new URLSearchParams({ c: saved.character, step: "result", r: saved.readingId }) : href;
              const content = (
                <>
                  <img src={`/chemi/thumb-${id}-128-v2.webp`} alt="" />
                  <span id={`chemi-copy-${id}`} className={styles.rowCopy}>
                    <span className={styles.rowTitle}>
                      <FanText role="item">{copy[id]}</FanText>
                      {href && earn && <AffinityBadge size="sm" amount={earn[1]} label={getGrowthCopy(locale).gain.replace("{n}", String(earn[1]))} />}
                    </span>
                    <FanText role="meta">{copy.descriptions[id]}</FanText>
                    {saved && <FanText role="label" className={styles.statusChip}>{copy.todayResult}</FanText>}
                    {href && (id === "pair" || id === "run") && <GameStatusChip game={id} copy={copy} locale={locale} />}
                  </span>
                </>
              );
              return destination ? (
                <Link
                  key={id}
                  aria-label={copy[id]}
                  aria-describedby={`chemi-copy-${id}`}
                  className={styles.row}
                  data-selected={active}
                  href={destination}
                  onClick={(event) => pickFirst(event, destination)}
                >
                  {content}
                </Link>
              ) : (
                <div key={id} className={styles.row} data-selected={active}>
                  {content}
                  <FanText role="label">{copy.ready}</FanText>
                </div>
              );
            })}
          {preview && category !== "games" && <Link className={styles.row} href={`/chemi/moabogi?locale=${locale}`} onClick={(event) => pickFirst(event, `/chemi/moabogi?locale=${locale}`)}>
            <img src="/chemi/thumb-overview-128-v2.webp" alt="" />
            <span className={styles.rowCopy}><FanText role="item">{copy.overview}</FanText>
              <FanText role="meta">{[copy.fortune, copy.saju, copy.zodiac, copy.tarot].join(" · ")}</FanText></span>
          </Link>}
        </div>
      </section>
      {choosing && <CreatorChoiceDialog open content={choosing} locale={locale} labels={choiceLabels}
        onOpenChange={(open) => { if (!open) setChoosing(null); }} />}
    </div>
  );
}
