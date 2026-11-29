"use client";

import type { newYearReading } from "@/server/chemi-engine/newyear";
import type { AppLocale } from "@/i18n/locales";
import { SaveResultImage } from "@/features/chemi/ui/result/save-result-image";
import { sajuTerms, pillarLabel } from "../saju/terms-i18n";
import { ReadingCreatorPicker } from "@/features/chemi/ui/reading-creator-picker";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { tenGodShort } from "../saju/terms";
import { gradeKey, luckValue } from "../fortune/deep/copy";
import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanState } from "@/components/fan-ui/fan-state";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { BirthSheet, type BirthInput } from "../fortune/birth-sheet";
import { saveBirth } from "../fortune/reading";
import styles from "../fortune/scene.module.css";

type Catalog = typeof import("@/features/chemi/i18n/locales/ko/chemi.json");
export function NewYearEntry({ catalog, locale }: { catalog: Catalog; locale: AppLocale }) {
  const { getAccessToken, login } = useByUsAuth();
  const [state, setState] = useState<"entry" | "empty" | "locked" | "error" | "result">("entry");
  const [creator, setCreator] = useState<"changha" | "elina" | "yuna" | null>(null);
  const [busy, setBusy] = useState(false);
  const [birthOpen, setBirthOpen] = useState(false);
  const [reading, setReading] = useState<Extract<ReturnType<typeof newYearReading>, { locked: false }> | null>(null);
  const monthName = (n: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027,n-1,1)));
  const keyword = reading && (locale === "ko" ? tenGodShort[reading.summary.annual.stemGod] : sajuTerms(locale).god(reading.summary.annual.stemGod));

  async function read(birth?: BirthInput) {
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (birth) await saveBirth(token, birth);
      const response = await fetch("/api/chemi/newyear", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({}),
      });
      if (response.status === 401) { login(); return; }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.birthRequired) setState("empty");
      else if (result.locked) setState("locked");
      else if (typeof result.summary?.score === "number") {
        setReading(result);
        setState("result");
      } else throw new Error();
    } catch { setState("error"); }
    finally { setBusy(false); setBirthOpen(false); }
  }

  return <div className={styles.page}>
    <div className={styles.stage} data-wide-art="">
      <picture className={styles.art}>
        <source media="(min-width: 768px)" srcSet="/chemi/newyear/pc-5x2.webp" />
        <img src="/chemi/newyear/mobile-9x4.webp" alt="" />
      </picture>
      <div className={styles.controls}>
        <FanHeading as="h1">{catalog.newyear.title}</FanHeading>
        {state === "entry" && <p>{catalog.home.saju} · {catalog.home.zodiac} · 2027</p>}
        {state === "empty" && <FanState kind="empty" title={catalog.newyear.birth} />}
        {state === "locked" && <FanState inline kind="empty" title={catalog.readingUi.unlockTime} />}
        {state === "error" && <FanState inline kind="error" title={catalog.readingUi.fortuneFailure} />}
        {state === "result" && reading && <>
          {creator ? <figure>
            <img src={`/chemi/newyear/${creator}.webp`} alt="" width={100} />
            <figcaption>{creatorName(creator, locale)} · {catalog.readingUi[creator === "elina" ? "amuletHandYo" : "amuletHandBan"]}</figcaption>
          </figure> : <ReadingCreatorPicker content="saju" locale={locale} onChoose={setCreator} />}
          <FanHeading>{keyword} · {reading.summary.score} · {catalog.readingUi[gradeKey(reading.summary.score)]}</FanHeading>
          <p>{pillarLabel("정미",locale)} · {locale === "ko" ? reading.summary.annual.stemGod : keyword} {reading.summary.dayRelations.map(kind => locale === "ko" ? kind : sajuTerms(locale).relation(kind)).join(" · ")}</p>
          <p>{catalog.newyear.houses} · {monthName(1)} {reading.summary.houses[0]} → {new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date("2027-07-27T00:00:00Z"))} {reading.summary.houses[1]}</p>
          <p>{catalog.readingUi.goodMonth} · {reading.summary.best.map(monthName).join(" · ")}</p>
          <p>{catalog.readingUi.restMonth} · {monthName(reading.summary.gentle)}</p>
          <ol>{reading.summary.flow.map((score,i) => <li data-row="" key={i}>{monthName(i+1)} · {score}</li>)}</ol>
          {reading.summary.luck && <p>{luckValue(reading.summary.luck.color, locale)} · {reading.summary.luck.number} · {luckValue(reading.summary.luck.direction, locale)}</p>}
          <dl>{(["love","money","work","rest","people","fandom"] as const).map(field => <div key={field}><dt>{catalog.readingUi[field === "rest" ? "health" : field]}</dt><dd>{reading.summary.fields[field]}</dd></div>)}</dl>
          <SaveResultImage frame="poster" primary title={keyword || catalog.newyear.title} detail={catalog.newyear.title + "\n" + reading.summary.score + " · " + catalog.readingUi.goodMonth + " " + reading.summary.best.map(monthName).join(" · ")} art="/chemi/newyear/result-9x16.webp" />
          <p>{catalog.newyear.monthly} · {new Intl.NumberFormat(locale, {style:"currency", currency:"KRW"}).format(1900)}</p>
        </>}
        {state !== "result" && <FanAction variant="primary" loading={busy} onClick={() => (state === "empty" || state === "locked") ? setBirthOpen(true) : void read()}>
          {state === "locked" ? catalog.readingUi.birthTime : state === "empty" ? catalog.newyear.birth : state === "error" ? catalog.readingUi.retry : catalog.readingUi.seeReading}
        </FanAction>}
      </div>
    </div>
    <BirthSheet open={birthOpen} busy={busy} error={null} onClose={() => setBirthOpen(false)} onSave={read} />
  </div>;
}
