"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./fan-number.module.css";

const COUNT_MS = 400;

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 값이 바뀔 때만 이전→새 값으로 400ms 카운트업. 첫 마운트와 reduced-motion은 즉시. */
function useCountUp(value: number, enabled: boolean) {
  const [shown, setShown] = useState(value);
  const previous = useRef(value);
  useEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (!enabled || from === value || prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / COUNT_MS);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(from + (value - from) * eased));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, enabled]);
  return shown;
}

/** 값이 바뀐 뒤 한 번만 `data-pulse`를 붙였다가 떼어 낸다(상시 깜빡임 없음). */
function usePulse(value: number, enabled: boolean): [boolean, () => void] {
  const [pulse, setPulse] = useState(false);
  const previous = useRef(value);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    if (!enabled || prefersReducedMotion()) return;
    setPulse(true);
    const timer = window.setTimeout(() => setPulse(false), COUNT_MS);
    return () => window.clearTimeout(timer);
  }, [value, enabled]);
  // The pulse ends with its animation; the timer only covers a browser that fires no animationend.
  return [pulse, () => setPulse(false)];
}

export type FanNumberProps = Readonly<{
  value: number;
  /** 숫자 뒤 한 번: `P`, `장`, `°`, `명`(문구는 화면이 넘긴다). */
  unit?: ReactNode;
  /** 숫자 옆에 동전 같은 단위 그림이 이미 있을 때: 단위 글자는 화면에 그리지 않고 화면 읽기에만 남긴다(대표 11/29 195363). `unit`이 있으면 쓰지 않는다. */
  spokenUnit?: string;
  /** sm 13/700 · md 16/700 · lg 24/850 · xl 24(390)/32(768+)/850 */
  size?: "sm" | "md" | "lg" | "xl";
  signDisplay?: "auto" | "always";
  countUp?: boolean;
  pulseOnChange?: boolean;
  locale: string;
  /** 앞 아이콘(코인 등). 장식이라 aria-hidden으로 그린다. */
  icon?: ReactNode;
  className?: string;
}>;

/** 자산 숫자(포인트·응모권·스탬프·온도). tabular-nums에 최대 자릿수 폭을 미리 잡아 카운트업 중에도 폭이 변하지 않는다.
 * `aria-live`는 붙이지 않는다(호출 쪽이 한 번만). 화면 판독기는 최종 값만 읽는다. */
export function FanNumber({ value, unit, spokenUnit, size = "md", signDisplay = "auto", countUp = false, pulseOnChange = false, locale, icon, className }: FanNumberProps) {
  const shown = useCountUp(value, countUp);
  const [pulse, endPulse] = usePulse(value, pulseOnChange);
  // 네 자리 수도 묶음 표시를 넣어 언어마다 표기가 섞이지 않게 한다(es 기본값은 '3906'·'38.429'로 갈린다).
  const formatted = shown.toLocaleString(locale, { useGrouping: "always", signDisplay });
  const final = value.toLocaleString(locale, { useGrouping: "always", signDisplay });
  const counting = shown !== value;
  // `/9` 같은 분모는 숫자와 한 덩어리 `1/9`로 읽혀야 한다. 사선 `/`은 글자 칸의 왼쪽 아래가 비어 있어 간격 2px 이 더 벌어져 보이므로 이 경우만 간격을 0으로 둔다.
  const fraction = typeof unit === "string" && unit.startsWith("/");
  // 카운트업 중에만 최종 값 폭을 잡아 옆 요소가 흔들리지 않게 한다. 멈춘 값은 글자 폭 그대로(앞 빈칸 없음).
  return <span className={[styles.number, styles[size], className ?? ""].filter(Boolean).join(" ")} data-number-role="asset" data-unit={fraction ? "fraction" : undefined} data-pulse={pulse ? "true" : undefined} onAnimationEnd={pulse ? endPulse : undefined}>
    {icon ? <span className={styles.icon} aria-hidden="true">{icon}</span> : null}
    <span className={styles.value} style={counting ? { minWidth: `${Math.max(formatted.length, final.length)}ch` } : undefined} aria-hidden={counting ? true : undefined}>{formatted}</span>
    {counting ? <span className={styles.srOnly}>{final}</span> : null}
    {unit ? <span className={styles.unit}>{unit}</span> : spokenUnit ? <span className={styles.srOnly}>{spokenUnit}</span> : null}
  </span>;
}

export type FanGaugeProps = Readonly<{
  value: number;
  max: number;
  /** progressbar 이름. */
  label: string;
  size?: "sm" | "md";
  /** 막대 오른쪽 13/700 글자(`4/6`). 막대 안에 넣지 않는다. */
  valueText?: ReactNode;
  /** 칸 나눔(7일 등). 칸 사이 2px. */
  segments?: number;
  className?: string;
}>;

/** 남은 양을 보여 주는 막대. 채움 폭 변화는 `--motion-layout`. */
export function FanGauge({ value, max, label, size = "md", valueText, segments, className }: FanGaugeProps) {
  const safeMax = Math.max(0, max);
  const clamped = Math.min(Math.max(0, value), safeMax);
  const ratio = safeMax === 0 ? 0 : clamped / safeMax;
  const text = typeof valueText === "string" ? valueText : `${clamped}/${safeMax}`;
  return <span className={[styles.gauge, styles[`gauge-${size}`], className ?? ""].filter(Boolean).join(" ")}>
    <span className={styles.track} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={clamped} aria-valuetext={text} data-segments={segments ? "true" : undefined}>
      {segments && segments > 1
        ? Array.from({ length: segments }, (_, index) => <span key={index} className={styles.segment} data-filled={index < Math.round(ratio * segments) ? "true" : undefined} />)
        : <span className={styles.fill} style={{ transform: `scaleX(${ratio})` }} />}
    </span>
    {valueText !== undefined ? <span className={styles.gaugeText} aria-hidden="true">{valueText}</span> : null}
  </span>;
}
