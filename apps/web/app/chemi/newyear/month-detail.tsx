"use client";

import { useState } from "react";
import type { newYearReading } from "@/server/chemi-engine/newyear";
import type { AppLocale } from "@/i18n/locales";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanText } from "@/components/fan-ui/fan-text";
import { ExtraPlayDialog } from "@/features/chemi/ui/extra-play-dialog";
import { fillCopy } from "@/features/chemi/ui/frame/birth-copy";
import { calendarLabel } from "@/features/chemi/i18n/calendar-label";
import { formatMileage } from "@/i18n/format-mileage";
import { sajuTerms, pillarLabel } from "../saju/terms-i18n";
import { gradeKey } from "../fortune/deep/copy";
import styles from "./result.module.css";

type Catalog = typeof import("@/features/chemi/i18n/locales/ko/chemi.json");
export type NewYearMonth = Extract<ReturnType<typeof newYearReading>, { locked: false }>["details"][number];
/** 서버가 센 값: 오늘 남은 무료 수, 다음 한 달의 마일리지 값(무료면 0), 잔액, 연 달의 풀이. */
export type NewYearMonths = { freeLeft: number; cost: number; points: number; opened: NewYearMonth[] };

export const fields = ["love", "money", "work", "rest", "people", "fandom"] as const;

/** 고른 달 하나의 풀이. 열지 않은 달은 여는 버튼만 두고, 마일리지가 드는 달은 쓰기 전에 확인한다. */
export function MonthDetail({ month, monthName, months, onOpen, catalog, locale }: {
  month: number; monthName: string; months: NewYearMonths;
  onOpen: (month: number, cost: number) => Promise<boolean>; catalog: Catalog; locale: AppLocale;
}) {
  const copy = catalog.newyear;
  const text = catalog.readingUi;
  const terms = locale === "ko" ? null : sajuTerms(locale);
  const detail = months.opened.find(item => item.month === month);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [failed, setFailed] = useState<number>();
  const price = formatMileage(months.cost, locale);
  const title = fillCopy(copy.monthTitle, { month: monthName });
  const openLabel = fillCopy(copy.openMonth, { month: monthName });
  const fieldName = (field: (typeof fields)[number]) => text[field === "rest" ? "health" : field];
  const day = (iso: string) => calendarLabel(locale, iso, { month: "short", day: "numeric", weekday: "short" });

  async function open() {
    setBusy(true);
    setFailed(undefined);
    const opened = await onOpen(month, months.cost);
    if (!opened) setFailed(month);
    setBusy(false);
    setConfirm(false);
  }

  return <div className={styles.month} data-newyear-month={detail ? "open" : "closed"} aria-live="polite">
    <div className={styles.monthHead}>
      <FanHeading as="h3">{title}</FanHeading>
      {detail
        ? <span className={styles.monthScore}>
          <FanNumber locale={locale} value={detail.score} />
          <FanText role="meta">{text[gradeKey(detail.score)]}</FanText>
        </span>
        : months.freeLeft > 0 && <FanText role="meta">{fillCopy(copy.freeLeft, { n: months.freeLeft })}</FanText>}
    </div>
    {detail ? <>
      <dl className={styles.days}>
        <div>
          <FanText as="dt" role="meta">{copy.topDay}</FanText>
          <FanText as="dd" role="item" className={styles.good}>{day(detail.bestDay)}</FanText>
        </div>
        <div>
          <FanText as="dt" role="meta">{copy.softDay}</FanText>
          <FanText as="dd" role="item" className={styles.gentle}>{day(detail.gentleDay)}</FanText>
        </div>
      </dl>
      <ul className={styles.monthFields}>
        {fields.map(field => <li data-row="" key={field}
          data-best={detail.strongest === field || undefined} data-gentle={detail.gentle === field || undefined}>
          <FanText role="meta">{fieldName(field)}</FanText>
          <FanNumber locale={locale} value={detail.fields[field]} />
        </li>)}
      </ul>
      <div className={styles.todo}>
        <FanText as="p" role="label">{copy.todo}</FanText>
        <ul>
          {[detail.strongest, detail.gentle].map((field, index) => <li data-row="" key={field}>
            <FanText role="meta" className={index ? styles.gentle : styles.good}>{fieldName(field)}</FanText>
            <FanText role="body">{text[detail.suggestions[index]!]}</FanText>
          </li>)}
        </ul>
      </div>
      <FanText as="p" role="meta">
        {[text.basis, pillarLabel(`${detail.pillar.heavenlyStem}${detail.pillar.earthlyBranch}`, locale),
          terms ? terms.god(detail.stemGod) : detail.stemGod,
          ...detail.dayRelations.map(kind => terms ? terms.relation(kind) : kind)].join(" · ")}
      </FanText>
    </> : <>
      {failed === month && <FanState inline bodyTitle kind="error" title={copy.monthFailure} />}
      <FanAction loading={busy} onClick={() => months.freeLeft > 0 ? void open() : setConfirm(true)}>
        {months.freeLeft > 0 ? openLabel : fillCopy(copy.openPrice, { month: monthName, price })}
      </FanAction>
    </>}
    <ExtraPlayDialog open={confirm} onOpenChange={setConfirm} onConfirm={() => void open()} busy={busy}
      locale={locale} points={months.points} cost={months.cost}
      labels={{ title: openLabel, extra: copy.monthly, pay: fillCopy(copy.spend, { price }) }} />
  </div>;
}
