import type { CSSProperties } from "react";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanText } from "@/components/fan-ui/fan-text";
import type catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import styles from "../fortune/result.module.css";
import page from "./page.module.css";

type Ui = typeof catalog.readingUi;
type FieldKey = "love" | "money" | "work" | "people";
type Period = "morning" | "afternoon" | "night";

const fieldKeys: readonly FieldKey[] = ["love", "money", "work", "people"];
const periodKeys: readonly Period[] = ["morning", "afternoon", "night"];
/** 서버가 주는 행운색 이름(한국어)의 견본 색. 다섯 가지뿐이다. */
const swatches: Record<string, string> = { 초록: "#3f9468", 빨강: "#d64545", 노랑: "#e9b52a", 하양: "#ffffff", 검정: "#1c1c1c" };
const RING = 34;
const CIRCUMFERENCE = 2 * Math.PI * RING;

const clampPercent = (value: number) => Math.max(0, Math.min(100, value));

export type InfographicProps = {
  ui: Ui;
  locale: string;
  fields: Record<FieldKey, number>;
  periods: Record<Period, number>;
  luckyColor: { name: string; label: string };
  luckyItem: string;
  luckyDirection: string;
  luckyHour: { start: number; end: number } | null;
  keywords: readonly { label: string; word: string }[];
  /** 오늘 뽑은 카드 그림(실제 카드 이미지). 역방향이면 거꾸로 보인다. */
  card: { src: string; name: string; reversed: boolean };
};

/** 오늘의 흐름: 분야 원형 지수 4개 · 시간대별 운 흐름 · 행운색 견본 · 오늘의 키워드 3개. 카드 상자 없이 구분선으로 나눈다. */
export function OverviewInfographic({ ui, locale, fields, periods, luckyColor, luckyItem, luckyDirection, luckyHour, keywords, card }: InfographicProps) {
  const top = fieldKeys.reduce((a, b) => (fields[b] > fields[a] ? b : a));
  const topPeriod = periodKeys.reduce((a, b) => (periods[b] > periods[a] ? b : a));
  const hours = luckyHour ? ui.hourRange.replace("{start}", String(luckyHour.start)).replace("{end}", String(luckyHour.end)) : null;
  return <>
    <section className={`${styles.section} ${styles.fieldsSec}`}>
      <FanHeading>{ui.todayFlow}</FanHeading>
      <ul className={page.rings}>
        {fieldKeys.map((key) => <li key={key} data-row="ring" className={page.ring} data-top={key === top || undefined}>
          <span className={page.ringGauge}>
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle className={page.ringTrack} cx="40" cy="40" r={RING} />
              <circle className={page.ringArc} cx="40" cy="40" r={RING}
                style={{ "--ring-offset": CIRCUMFERENCE * (1 - clampPercent(fields[key]) / 100), "--ring-length": CIRCUMFERENCE } as CSSProperties} />
            </svg>
            <FanNumber locale={locale} value={fields[key]} size="lg" />
          </span>
          <FanText role="meta">{ui[`star_${key}`]}</FanText>
        </li>)}
      </ul>
    </section>
    <section className={`${styles.section} ${styles.fieldsSec}`}>
      <div className={page.flow}>
        <svg viewBox="0 0 300 112" preserveAspectRatio="none" aria-hidden="true">
          <path className={page.flowArea} d={`M50 ${flowY(periods.morning)} L150 ${flowY(periods.afternoon)} L250 ${flowY(periods.night)} L250 112 L50 112 Z`} />
          <path className={page.flowLine} d={`M50 ${flowY(periods.morning)} L150 ${flowY(periods.afternoon)} L250 ${flowY(periods.night)}`} />
        </svg>
        {periodKeys.map((key, index) => <span key={key} className={page.flowPoint} data-top={key === topPeriod || undefined}
          style={{ "--x": `${(index * 2 + 1) * 16.6667}%`, "--y": `${flowY(periods[key]) / 112 * 100}%` } as CSSProperties}>
          <FanNumber locale={locale} value={periods[key]} />
          <i />
        </span>)}
      </div>
      <div className={page.flowLabels}>{periodKeys.map((key) => <FanText key={key} role="meta">{ui[key]}</FanText>)}</div>
      {hours && <FanText role="meta">{ui.luckyTime} · {hours}</FanText>}
    </section>
    <section className={`${styles.section} ${styles.fieldsSec}`}>
      <div className={page.luck}>
        <span className={page.swatch} style={{ "--swatch": swatches[luckyColor.name] ?? "var(--color-ink)" } as CSSProperties} aria-hidden="true" />
        <span className={page.luckText}>
          <FanText role="item">{luckyColor.label}</FanText>
          <FanText role="meta">{luckyItem} · {luckyDirection}</FanText>
        </span>
      </div>
    </section>
    <section className={`${styles.section} ${styles.fieldsSec}`}>
      <div className={page.tarotKeys}>
        <img className={page.card} src={card.src} alt={card.name} data-reversed={card.reversed || undefined} width={104} height={180} loading="lazy" />
        <ul className={page.keywords}>
          {keywords.map(({ label, word }) => <li key={label} data-row="keyword"><FanText role="meta">{label}</FanText><FanText role="item">{word}</FanText></li>)}
        </ul>
      </div>
    </section>
  </>;
}

/** 시간대 점수(50~98)를 112 높이 그림의 세로 위치로. 높을수록 위. */
function flowY(score: number) {
  return 88 - Math.max(0, Math.min(1, (score - 50) / 48)) * 52;
}
