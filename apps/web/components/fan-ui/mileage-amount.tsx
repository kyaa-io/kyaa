import type { ReactNode } from "react";
import { formatMileage } from "@/i18n/format-mileage";
import { REWARD_ICON_SRC } from "@/components/fan-ui/reward-icon";
import styles from "./mileage-amount.module.css";

/** earn: 받는 마일리지(노란 알약 · `+N`). spend: 쓴 마일리지(`−N`). price: 값·잔액(`N`). */
export type MileageAmountKind = "earn" | "spend" | "price";

/**
 * 마일리지 금액의 한 가지 모양: 코인 그림 + 숫자. 단위 글자(마일리지·miles…)는 화면에 그리지 않고 화면 읽기 이름에만 둔다(대표 11/29 195363).
 * 받는 금액은 EarnBadge와 같은 노란 알약, 쓰거나 값을 말하는 금액은 알약 없이 코인과 숫자만이라 한눈에 구분된다.
 */
export function MileageAmount({ value, locale, kind = "price", className }: { value: number; locale: string; kind?: MileageAmountKind; className?: string }) {
  const sign = kind === "earn" ? "+" : kind === "spend" ? "−" : "";
  const number = `${sign}${Math.abs(value).toLocaleString(locale)}`;
  const spoken = formatMileage(kind === "spend" ? -Math.abs(value) : value, locale, kind === "earn" ? "always" : "auto");
  return (
    <span className={[styles.amount, className].filter(Boolean).join(" ")} data-mileage-amount={kind}>
      <img src={REWARD_ICON_SRC.point} width={16} height={16} alt="" aria-hidden="true" />
      <span aria-hidden="true" data-mileage-value="">{number}</span>
      <span className={styles.srOnly}>{spoken}</span>
    </span>
  );
}

const SLOT = /\{(\w+)\}/g;

/**
 * 번역 문장 안의 `{키}` 자리를 마일리지 금액으로 바꾼다. 문장 순서는 언어마다 달라서 번역 문장을 그대로 두고 자리만 채운다.
 * `amounts`에 없는 `{키}`는 `values`의 글자로, 거기도 없으면 그대로 둔다.
 */
export function MileageText({ template, amounts, locale, values = {} }: {
  template: string;
  amounts: Record<string, { value: number; kind?: MileageAmountKind }>;
  locale: string;
  values?: Record<string, string | number>;
}): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of template.matchAll(SLOT)) {
    const key = match[1]!;
    const amount = amounts[key];
    const text = values[key];
    if (!amount && text === undefined) continue;
    if (match.index > last) parts.push(template.slice(last, match.index));
    parts.push(amount ? <MileageAmount key={`${key}-${match.index}`} value={amount.value} kind={amount.kind} locale={locale} /> : String(text));
    last = match.index + match[0].length;
  }
  if (last < template.length) parts.push(template.slice(last));
  return <>{parts}</>;
}
