"use client";

import { SaveResultImage } from "@/features/chemi/ui/result/save-result-image";
import type { computeChristmasResult } from "@/server/chemi-engine/christmas";
import type { AppLocale } from "@/i18n/locales";
import { calendarLabel } from "@/features/chemi/i18n/calendar-label";
import { fillCopy } from "@/features/chemi/ui/frame/birth-copy";
import { luckValue } from "../fortune/deep/copy";
import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanText } from "@/components/fan-ui/fan-text";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { BirthSheet, type BirthInput } from "../fortune/birth-sheet";
import { saveBirth } from "../fortune/reading";
import styles from "../fortune/scene.module.css";
import { ChristmasBasis } from "./basis";
import basisStyles from "./basis.module.css";

type Catalog = typeof import("@/features/chemi/i18n/locales/ko/chemi.json");
export function ChristmasEntry({ catalog, locale }: { catalog: Catalog; locale: AppLocale }) {
  const { getAccessToken, login } = useByUsAuth();
  const [state, setState] = useState<"entry" | "empty" | "locked" | "error" | "result">("entry");
  const [busy, setBusy] = useState(false);
  const [birthOpen, setBirthOpen] = useState(false);
  const [reading, setReading] = useState<Extract<ReturnType<typeof computeChristmasResult>, { locked: false }> | null>(null);
  const copy = catalog.christmas;
  const { grades, lines } = copy;
  const [introBefore, introAfter] = copy.intro.split("{dates}");
  // 날짜 하나가 두 줄로 갈라지지 않게 안쪽 빈칸을 줄바꿈 없는 빈칸으로 바꾼다.
  const dateLabel = (day: string) => calendarLabel(locale, day, { month: "long", day: "numeric" }).replaceAll(" ", "\u00a0");
  // 날짜 한 조각: 12. 12.(토). 날짜 안에서 줄이 갈라지지 않게 안쪽 빈칸을 줄바꿈 없는 빈칸으로 바꾼다.
  const shortDate = (day: string) => calendarLabel(locale, day, { month: "numeric", day: "numeric", weekday: "short" }).replaceAll(" ", "\u00a0");
  // 몽골어 달 이름은 브라우저 ICU 에 기대지 않는다(calendarLabel 과 같은 이유).
  const monthLabel = (month: string) => locale === "mn"
    ? `${month.slice(0, 4)} оны ${Number(month.slice(5))}-р сар`
    : new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  const nextMonth = reading?.nextMonth ? fillCopy(copy.nextMonth, { month: monthLabel(reading.nextMonth) }) : "";
  // 날짜는 화면에서는 맨 위 한 조각, 저장 카드에서는 그림의 작은 칸 둘에 적는다. 본문 문장으로 되풀이하지 않는다.
  const scoreLines = reading ? [
    fillCopy(reading.topPercent <= 50 ? copy.scoreRank : copy.score, { score: reading.score, n: reading.topPercent }),
    lines[reading.grade]!,
  ] : [];
  // 기회 날은 점수 순으로 받아 오므로 보여 줄 때는 날짜 순으로 놓는다.
  const opportunityDates = reading ? [...reading.opportunityDates].sort() : [];
  const detail = scoreLines.join("\n");
  const cardExtras = reading ? { label: opportunityDates.length > 0 ? copy.datesLabel : undefined,
    boxes: opportunityDates.map(day => shortDate(day)), footer: nextMonth || undefined } : undefined;
  const luck = reading?.fortune.luck;
  const luckLine = luck ? fillCopy(luck.luckyHour ? copy.luck : copy.luckNoHour, {
    color: luckValue(luck.color, locale),
    direction: luckValue(luck.direction, locale),
    hours: luck.luckyHour ? fillCopy(catalog.readingUi.hourRange, { start: luck.luckyHour.start, end: luck.luckyHour.end }) : "",
  }) : "";

  async function read(birth?: BirthInput) {
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (birth) await saveBirth(token, birth);
      const response = await fetch("/api/chemi/christmas", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ character: "changha" }),
      });
      if (response.status === 401) { login(); return; }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.birthRequired) setState("empty");
      else if (result.locked) setState("locked");
      else if (typeof result.score === "number") {
        setReading(result);
        setState("result");
      } else throw new Error();
    } catch { setState("error"); }
    finally { setBusy(false); setBirthOpen(false); }
  }

  return <div className={styles.page}>
    <div className={styles.stage}>
      <picture className={styles.art}>
        <source media="(min-width: 768px)" srcSet="/chemi/christmas/pc-5x2.webp" />
        <img src="/chemi/christmas/mobile-9x4.webp" alt="" />
      </picture>
      <div className={styles.controls}>
        <FanHeading as="h1">{catalog.home.christmas}</FanHeading>
        {state === "entry" && <p>{introBefore}<span className={styles.keepTogether}>{copy.holiday}</span>{introAfter}</p>}
        {state === "empty" && <FanState kind="empty" title={catalog.christmas.birth} />}
        {state === "locked" && <FanState inline kind="empty" title={catalog.readingUi.unlockTime} />}
        {state === "error" && <FanState inline kind="error" title={catalog.readingUi.fortuneFailure} />}
        {state === "result" && reading && <>
          {opportunityDates.length > 0 && <div className={basisStyles.firstPiece}>
            <FanHeading>{opportunityDates.flatMap((day, index) => [
              index > 0 ? " " : null, <span key={day} className={basisStyles.date}>{shortDate(day)}</span>,
            ])}</FanHeading>
            <FanText role="meta">{copy.datesLabel}</FanText>
          </div>}
          {nextMonth && <p>{nextMonth}</p>}
          <FanHeading>{grades[reading.grade]}</FanHeading>
          {scoreLines.map(line => <p key={line}>{line}</p>)}
          <p>{fillCopy(copy.saju, { date: dateLabel(reading.fortuneDate), score: reading.fortune.fields.love })}</p>
          <p>{fillCopy(copy.star, { date: dateLabel(reading.star.date), count: reading.star.reading.stars.love })}</p>
          <p>{luckLine}</p>
          <ChristmasBasis copy={copy} locale={locale} pillars={reading.pillars} date={dateLabel(reading.fortuneDate)}
            dayPillar={reading.fortune.evidence.dayPillar} relation={reading.fortune.evidence.relation} />
          <SaveResultImage frame primary title={grades[reading.grade]} detail={detail} extras={cardExtras} art="/chemi/christmas/result-9x16.webp" />
        </>}
        {state !== "result" && <FanAction variant="primary" loading={busy} onClick={() => (state === "empty" || state === "locked") ? setBirthOpen(true) : void read()}>
          {state === "locked" ? catalog.readingUi.birthTime : state === "empty" ? catalog.christmas.birth : state === "error" ? catalog.readingUi.retry : catalog.readingUi.seeReading}
        </FanAction>}
      </div>
    </div>
    <BirthSheet open={birthOpen} busy={busy} error={null} onClose={() => setBirthOpen(false)} onSave={read} />
  </div>;
}
