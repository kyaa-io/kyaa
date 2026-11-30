"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import styles from "./fusion-reveal.module.css";

const PLAY_MS = 2800;
/** 움직임을 줄인 설정에서는 합쳐진 정지 그림만 잠깐 보인다. */
const STILL_MS = 1400;
const seenKey = (day: string) => `chemi-overview-fusion:${day}`;

/** 오늘 이 기기에서 처음 여는 결과만 연출한다. 저장소를 못 쓰면 매번 건너뛰어 결과를 막지 않는다. */
function shouldPlay(day: string) {
  try {
    if (localStorage.getItem(seenKey(day))) return false;
    localStorage.setItem(seenKey(day), "1");
    return true;
  } catch {
    return false;
  }
}

/**
 * 결과 앞 2~3초: 사주·타로·별자리 상징이 돌며 한 점으로 모인 뒤 결과가 열린다.
 * 날짜마다 처음 한 번만 나오고 건너뛸 수 있다. 영상 파일 없이 SVG·CSS 로 그려 어떤 화면 크기에서도 선명하다.
 */
export function FusionReveal({ day, label, skipLabel, children }: { day: string; label: string; skipLabel: string; children: ReactNode }) {
  const [playing, setPlaying] = useState<boolean | null>(null);
  const [still, setStill] = useState(false);
  // 개발 모드는 효과를 두 번 돌린다. 날짜마다 한 번만 정해야 두 번째 실행이 방금 적은 '봤음'을 보고 연출을 끄지 않는다.
  const decided = useRef<string | null>(null);
  useEffect(() => {
    if (decided.current === day) return;
    decided.current = day;
    if (!shouldPlay(day)) return setPlaying(false);
    setStill(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    setPlaying(true);
  }, [day]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setPlaying(false), still ? STILL_MS : PLAY_MS);
    return () => window.clearTimeout(timer);
  }, [playing, still]);
  // 첫 판단 전에는 결과를 그리지 않아 결과가 번쩍 보였다가 사라지는 일이 없다.
  if (playing === null) return null;
  if (!playing) return <>{children}</>;
  return (
    <section className={styles.stage} role="status" aria-label={label} data-fusion={still ? "still" : "play"}>
      <div className={styles.field} aria-hidden="true">
        <span className={styles.ring} />
        <span className={`${styles.ring} ${styles.ringOuter}`} />
        <span className={`${styles.orbit} ${styles.saju}`}><Saju /></span>
        <span className={`${styles.orbit} ${styles.tarot}`}><Tarot /></span>
        <span className={`${styles.orbit} ${styles.star}`}><Star /></span>
        <span className={styles.glow} />
        <span className={styles.core} />
        <span className={styles.flash} />
      </div>
      <FanAction variant="neutral" size="sm" className={styles.skip} onClick={() => setPlaying(false)}>{skipLabel}</FanAction>
    </section>
  );
}

/** 사주: 오행 다섯 점이 원 안에 놓인 모양. */
function Saju() {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="32" cy="32" r="27" />
      <path d="M32 11 L52 25 L44 49 L20 49 L12 25 Z" opacity=".55" />
      {[[32, 11], [52, 25], [44, 49], [20, 49], [12, 25]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="currentColor" />)}
    </svg>
  );
}

/** 타로: 세운 카드 한 장과 가운데 별. */
function Tarot() {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="15" y="6" width="34" height="52" rx="5" />
      <rect x="20" y="11" width="24" height="42" rx="3" opacity=".55" />
      <path d="M32 21 L35 29 L43 29 L37 34 L39 42 L32 37 L25 42 L27 34 L21 29 L29 29 Z" fill="currentColor" />
    </svg>
  );
}

/** 별자리: 별 다섯 개를 이은 선. */
function Star() {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 44 L24 26 L38 34 L46 14 L56 30" opacity=".55" />
      {[[10, 44, 4], [24, 26, 3], [38, 34, 3], [46, 14, 5], [56, 30, 3]].map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="currentColor" />)}
    </svg>
  );
}
