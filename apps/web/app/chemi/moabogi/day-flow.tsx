import type { CSSProperties } from "react";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanText } from "@/components/fan-ui/fan-text";
import type catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import page from "./page.module.css";

type Period = "morning" | "afternoon" | "night";
const periodKeys: readonly Period[] = ["morning", "afternoon", "night"];

/** 오늘의 흐름: 시간대별 운. 분야 점수·행운·타로는 위 카드에 있어 여기서 되풀이하지 않는다. */
export function DayFlow({ ui, locale, periods }: { ui: typeof catalog.readingUi; locale: string; periods: Record<Period, number> }) {
  const topPeriod = periodKeys.reduce((a, b) => (periods[b] > periods[a] ? b : a));
  return <section className={page.flowSection}>
    <FanHeading>{ui.todayFlow}</FanHeading>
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
  </section>;
}

/** 시간대 점수(50~98)를 112 높이 그림의 세로 위치로. 높을수록 위. */
function flowY(score: number) {
  return 88 - Math.max(0, Math.min(1, (score - 50) / 48)) * 52;
}
