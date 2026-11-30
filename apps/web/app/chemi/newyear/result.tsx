"use client";

import { useState } from "react";
import type { newYearReading } from "@/server/chemi-engine/newyear";
import type { AppLocale } from "@/i18n/locales";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanAvatarRail } from "@/components/fan-ui/fan-avatar-rail";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { SaveResultImage } from "@/features/chemi/ui/result/save-result-image";
import { fillCopy } from "@/features/chemi/ui/frame/birth-copy";
import { calendarLabel } from "@/features/chemi/i18n/calendar-label";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Check } from "@/components/fan-ui/fan-icons";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { TenGod } from "../saju/chart";
import { sajuTerms, pillarLabel } from "../saju/terms-i18n";
import { gradeKey, luckValue } from "../fortune/deep/copy";
import { MonthDetail, fields, type NewYearMonths } from "./month-detail";
import styles from "./result.module.css";

type Catalog = typeof import("@/features/chemi/i18n/locales/ko/chemi.json");
export type NewYearSummary = Extract<ReturnType<typeof newYearReading>, { locked: false }>["summary"];

const creators = ["changha", "elina", "yuna"] as const;
/** 올해 키워드는 2027 천간이 내 일간에게 무슨 십신인지로 고른다(기획 C3 2장). */
const keywordIds: Record<TenGod, keyof Catalog["newyear"]["keywords"]> = {
  비견: "bigyeon", 겁재: "geopjae", 식신: "siksin", 상관: "sanggwan", 편재: "pyeonjae",
  정재: "jeongjae", 편관: "pyeongwan", 정관: "jeonggwan", 편인: "pyeonin", 정인: "jeongin",
};

export function NewYearResult({ summary, months, onOpenMonth, catalog, locale }: {
  summary: NewYearSummary; months: NewYearMonths; onOpenMonth: (month: number, cost: number) => Promise<boolean>;
  catalog: Catalog; locale: AppLocale;
}) {
  const [creator, setCreator] = useState<(typeof creators)[number]>("changha");
  // 처음에는 가장 좋은 달을 골라 둔다.
  const [selected, setSelected] = useState(summary.best[0]!);
  const copy = catalog.newyear;
  const text = catalog.readingUi;
  const terms = locale === "ko" ? null : sajuTerms(locale);
  // 몽골어는 브라우저에 달 이름 자료가 없으면 영어로 나와 calendarLabel 과 같은 꼴을 직접 적는다.
  const month = (n: number, style: "long" | "short" = "long") => locale === "mn" ? `${n}-р сар`
    : new Intl.DateTimeFormat(locale, { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(2027, n - 1, 1)));
  const keyword = copy.keywords[keywordIds[summary.annual.stemGod]];
  const turns = [
    summary.dayRelations.includes("충") && copy.clash,
    summary.dayRelations.some(kind => kind.endsWith("합")) && copy.harmony,
  ].filter(Boolean).join(" · ");
  const grade = text[gradeKey(summary.score)];
  const best = summary.best.map(n => month(n)).join(" · ");
  const jupiterMoves = calendarLabel(locale, "2027-07-27", { month: "short", day: "numeric" });
  const house = (n: number) => fillCopy(copy.house, { n });
  const basis = [
    // hangul-ok: 2027 간지 조회 키. pillarLabel 이 선택 언어 표기로 바꾼다.
    [text.tableTengod, `${pillarLabel("정미", locale)} · ${terms ? terms.god(summary.annual.stemGod) : summary.annual.stemGod}`],
    [text.tableRelation, summary.dayRelations.map(kind => terms ? terms.relation(kind) : kind).join(" · ")],
    [copy.houses, `${month(1)} ${house(summary.houses[0]!)} → ${jupiterMoves} ${house(summary.houses[1]!)}`],
  ].filter(([, value]) => value);

  return <article className={styles.result} data-newyear-result="" data-chemi-hide-dm="">
    <div className={styles.main}>
      <header className={styles.head}>
        <FanText as="p" role="meta">{copy.title}</FanText>
        <div className={styles.score}>
          <FanNumber size="lg" locale={locale} value={summary.score} />
          <FanText role="item">{grade}</FanText>
        </div>
        <FanHeading as="h1">{keyword}</FanHeading>
        {turns && <FanText as="p" role="body">{turns}</FanText>}
      </header>
      <section className={styles.months}>
        <FanHeading>{text.months}</FanHeading>
        <div className={styles.picks}>
          <FanText as="p" role="label" className={styles.good}>{text.goodMonth} · {best}</FanText>
          <FanText as="p" role="label" className={styles.gentle}>{text.restMonth} · {month(summary.gentle)}</FanText>
        </div>
        <ol>
          {summary.flow.map((score, index) => {
            const opened = months.opened.some(item => item.month === index + 1);
            return <li data-row="" key={index}
              data-best={summary.best.includes(index + 1) || undefined}
              data-gentle={summary.gentle === index + 1 || undefined}>
              <FanAction variant="text" fullWidth className={styles.cell} aria-pressed={selected === index + 1} onClick={() => setSelected(index + 1)}>
                <FanText role="meta">{month(index + 1, "short")}</FanText>
                <FanNumber locale={locale} value={score} />
                {opened && <span className={styles.opened} role="img" aria-label={copy.opened}><FanIcon icon={Check} size={16} /></span>}
              </FanAction>
            </li>;
          })}
        </ol>
        <MonthDetail key={selected} month={selected} monthName={month(selected)} months={months}
          onOpen={onOpenMonth} catalog={catalog} locale={locale} />
      </section>
      <section className={styles.basis}>
        <dl>
          {basis.map(([label, value]) => <div key={label}>
            <FanText as="dt" role="meta">{label}</FanText>
            <FanText as="dd" role="body">{value}</FanText>
          </div>)}
        </dl>
        {summary.luck && <FanText as="p" role="body">
          {fillCopy(text.luckyPair, { color: luckValue(summary.luck.color, locale), number: summary.luck.number })}
          {" · "}{text.tableDirection} {luckValue(summary.luck.direction, locale)}
        </FanText>}
      </section>
    </div>
    <div className={styles.side}>
      <FanSurface tone="focus" className={styles.creator}>
        <FanAvatarRail locale={locale} label={text.favorite} current={creator}
          items={creators.map(key => ({ key, name: creatorName(key, locale), image: { src: `/chemi/newyear/${key}.webp` }, onSelect: () => setCreator(key) }))} />
        <FanText as="p" role="item">{creator === "elina" ? copy.lineYo : copy.lineBan}</FanText>
      </FanSurface>
      <section className={styles.areas}>
        <FanHeading>{text.areas}</FanHeading>
        <ul>
          {fields.map(field => <li data-row="" key={field}>
            <FanText role="label">{text[field === "rest" ? "health" : field]}</FanText>
            <FanNumber locale={locale} value={summary.fields[field]} />
            <span className={styles.bar} aria-hidden="true">
              <i style={{ width: `${summary.fields[field]}%` }} />
            </span>
          </li>)}
        </ul>
      </section>
      <div className={styles.save}>
        <SaveResultImage frame="poster" primary title={keyword}
          detail={`${copy.title}\n${summary.score} · ${text.goodMonth} ${best}`} art="/chemi/newyear/result-9x16.webp" />
        <FanAction variant="text" href={`/chemi?locale=${locale}`}>{text.otherGames}</FanAction>
      </div>
    </div>
  </article>;
}
