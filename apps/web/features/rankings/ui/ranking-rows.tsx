"use client";
import { useMileageDisplay } from "@/i18n/mileage-display";
import { formatMileage } from "@/i18n/format-mileage";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { ChevronDown, ChevronUp, Heart } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ProfileModal, type ProfileModalPerson } from "@/features/group-social/profile-modal";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanAction } from "@/components/fan-ui/fan-action";
import { RollingNumber } from "@/components/fan-ui/rolling-number";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { fanLoginHref } from "@/components/login-href";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { Avatar } from "@/features/profile/ui/avatar";
import { levelLabel } from "@/features/passport/domain/passport-read-model";
import { fanStageKeySubdivision, fanStageLabel } from "@/features/rewards/domain/fan-stage";
import { AuthorTierBadge } from "@/features/rewards/ui/author-tier-badge";
import { FanTierBadge } from "@/features/rewards/ui/fan-tier-badge";
import type { AppLocale } from "@/i18n/locales";
import {
  type HomeRankingPeriod, type HomeCreatorMetric, type HomeCreatorRanking, type HomeCreatorRankingRow, type HomeFanMetric, type HomeFanRanking, type HomeFanRankingRow,
} from "../domain/types";
import { rankingUrl, type RankingMetric, type RankingSeed, type RankingsTab } from "../domain/ranking-url";
import { useHydrated } from "./use-hydrated";
import { fanAvatar } from "./rankings-content";
import { rankingsText } from "./rankings-copy";
import { RankRowPanel } from "./rank-row-panel";
import { RankUnit, type RankUnitKind } from "./rank-unit";
import { useRankExpand } from "./use-rank-expand";

/** Rows that take turns opening on their own (the five a closed list shows) and the time before the first change; see `useRankExpand`. */
const CYCLE_ROWS = 5;
export type RowCycle = { firstDelayMs?: number };
import { useRankingResource } from "./use-ranking-resource";
import { useOnlineCreators } from "./use-online-creators";
import { chatCopy } from "@/features/groups/ui/chat-copy";
import styles from "./ranking-rows.module.css";

/** Rows of the platform rankings on the home page: rank, picture, name, movement and the metric's value on one 52px line; today's gain and the way to first place are in the opened row. */

export { rankingUrl, type RankingMetric, type RankingsTab };
/** The ranking is read again every minute while the page is visible (the server keeps the snapshot it built and rewrites it on the first read after ten minutes, so a read inside the
 * minute costs the stored answer and a changed number reaches the screen within about a minute of being built). A little jitter keeps the readers from arriving together. */
const MIN_GAP_MS = 60 * 1000;
const JITTER_MS = 30 * 1000;
export function nextReadDelay(random = Math.random) {
  return MIN_GAP_MS + Math.floor(random() * JITTER_MS);
}

/** Reads the ranking and reads it again, quietly (rows stay on screen), every minute: by a timer while the page is visible (it stops when the tab is hidden), or at once when the
 * tab comes back after that moment. A failed re-read tries again a minute later. Never more often than once a minute. */
/** A first read that fails is tried again by itself 2 s, 4 s and 8 s later (with up to 1 s of spread) before the error stays.
 * Spread out like this, a crowd of open tabs does not ask a struggling server again all at the same moment (12/02 06:10). */
export const RANKING_RETRY_DELAYS_MS = [2_000, 4_000, 8_000] as const;
const RANKING_RETRY_SPREAD_MS = 1_000;
/** After each press of 다시 시도 the next press waits 2 s, then 4 s, then 8 s (a press meanwhile runs when the wait ends), so pressing
 * again and again cannot pile reads on a struggling server. */
export const RANKING_RETRY_PRESS_GAPS_MS = [2_000, 4_000, 8_000] as const;
export function useLiveRanking<T extends { computedAt: string | null }>(url: string, parse: (value: unknown) => T, member?: { seed: RankingSeed | null; holdGuestRead: boolean }) {
  const { state, retry, refresh } = useRankingResource(url, parse, member);
  const data = state.status === "ready" ? state.data : null;
  const failed = state.status === "error";
  const retries = useRef(0);
  // Another list (a period switch) starts its own count; this runs before the effect below.
  useEffect(() => { retries.current = 0; }, [url]);
  useEffect(() => {
    if (!failed) { if (data) retries.current = 0; return; }
    const delay = RANKING_RETRY_DELAYS_MS[retries.current];
    if (delay === undefined) return;
    const timer = setTimeout(() => { retries.current += 1; retry(); }, delay + Math.floor(Math.random() * RANKING_RETRY_SPREAD_MS));
    return () => clearTimeout(timer);
  }, [failed, data, retry, url]);
  const presses = useRef({ count: 0, nextAt: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  useEffect(() => { if (data) presses.current.count = 0; }, [data]);
  useEffect(() => { const press = presses.current; return () => clearTimeout(press.timer); }, []);
  const pressRetry = useCallback(() => {
    const press = presses.current;
    if (press.timer) return;
    const now = Date.now();
    const at = Math.max(now, press.nextAt);
    press.nextAt = at + RANKING_RETRY_PRESS_GAPS_MS[Math.min(press.count, RANKING_RETRY_PRESS_GAPS_MS.length - 1)];
    press.count += 1;
    if (at === now) { retry(); return; }
    press.timer = setTimeout(() => { press.timer = undefined; retry(); }, at - now);
  }, [retry]);
  const due = useRef(0);
  useEffect(() => {
    if (!data) return;
    due.current = Date.now() + nextReadDelay();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A quiet re-read that fails keeps the rows (the same answer object), so this effect would not run again: the next try is armed here,
    // a minute later. A re-read that succeeds brings a new answer, and the effect starts over from its snapshot.
    const read = () => { due.current = Date.now() + MIN_GAP_MS + Math.floor(Math.random() * JITTER_MS); refresh(); arm(); };
    function arm() {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = setTimeout(read, Math.max(0, due.current - Date.now()));
    }
    const back = () => { if (document.visibilityState === "visible" && Date.now() >= due.current) read(); else arm(); };
    arm();
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [data, refresh]);
  return { state, retry: pressRetry };
}
export type Live<T extends { computedAt: string | null }> = ReturnType<typeof useLiveRanking<T & { fetchedAt?: string }>>;

/** First look at a list: the rows come in one after another from place 1 (opacity and 8px rise, 200ms, 90ms apart, at most 9 steps), places of the two columns together.
 * A ▲▼ the row carries pops in right after its row. Nothing else moves on entry: the flash of a number is kept for a value that changes while the visitor watches (사용자 11/13 09:0x, 11/17 16:24). */
const ENTER_MS = 200;
const ENTER_EASE = "cubic-bezier(.2, 0, 0, 1)";
const MOVE_MS = 450;
const MARK_MS = 500;
const ROLL_MS = 850;
const ROLL_EASE = "cubic-bezier(0.33, 1, 0.68, 1)";
const ROW_STAGGER_MS = 90;
const rowDelay = (index: number) => Math.min(index, 9) * ROW_STAGGER_MS;
const reducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const inView = (node: HTMLElement) => { const box = node.getBoundingClientRect(); return document.visibilityState === "visible" && box.height > 0 && Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0) >= Math.min(box.height * 0.6, window.innerHeight); };
/** A value that changes while the visitor watches flashes: its box takes the accent line colour for 300ms and lets go, twice (사용자 대표 11/17 16:24 "라이브 정보이므로 숫자 변경 시 깜빡깜빡").
 * Only the number (`data-flash-target="value"`) and today's gain (`"gain"`) flash, never the row. `data-flash` is on the target while it runs. Reduced motion: no repeat, one soft colour pass. */
const FLASH_MS = 600;
const FLASH_REDUCED_MS = 900;
type FlashKind = "value" | "gain";
const flashing = new WeakMap<HTMLElement, Animation>();
export function flashNumbers(node: HTMLElement, kinds: ReadonlySet<FlashKind>, delay = 0) {
  const reduced = reducedMotion();
  const off = { backgroundColor: "transparent", boxShadow: "0 0 0 3px transparent" };
  const on = { backgroundColor: "var(--color-accent-line)", boxShadow: "0 0 0 3px var(--color-accent-line)" };
  const keyframes = reduced ? [off, { ...on, offset: 0.12 }, { ...on, offset: 0.7 }, off] : [off, { ...on, offset: 0.125 }, { ...on, offset: 0.25 }, { ...off, offset: 0.5 }, { ...on, offset: 0.625 }, { ...on, offset: 0.75 }, off];
  for (const kind of kinds) {
    const target = node.querySelector<HTMLElement>(`[data-flash-target="${kind}"]`);
    if (!target || typeof target.animate !== "function") continue;
    flashing.get(target)?.cancel();
    const animation = target.animate(keyframes, { duration: reduced ? FLASH_REDUCED_MS : FLASH_MS, easing: "linear", delay });
    flashing.set(target, animation);
    target.dataset.flash = "";
    const release = () => { if (flashing.get(target) === animation) { flashing.delete(target); delete target.dataset.flash; } };
    animation.onfinish = release;
    animation.oncancel = release;
  }
}
/** v3: places became 1, 2, 3 … with no shared place (11/13 04:34); a v2 memory holds shared places (1, 2, 2, 2) and would read every tied row as moved. */
const SEEN_PREFIX = "kyaa:rank-seen3:";
/** What the visitor last saw in one list and period: each row's value and rank, by row key. */
type Seen = { values: Map<string, number>; ranks: Map<string, number> };
function readSeen(memory: string): Seen | null {
  try {
    const raw = window.localStorage.getItem(SEEN_PREFIX + memory);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object" || !("v" in parsed) || !("r" in parsed)) return null;
    const numbers = (value: unknown) => new Map(Object.entries(value && typeof value === "object" ? value : {}).filter((entry): entry is [string, number] => typeof entry[1] === "number"));
    return { values: numbers(parsed.v), ranks: numbers(parsed.r) };
  } catch { return null; }
}
function saveSeen(memory: string, seen: Seen) {
  try { window.localStorage.setItem(SEEN_PREFIX + memory, JSON.stringify({ v: Object.fromEntries(seen.values), r: Object.fromEntries(seen.ranks) })); } catch { /* storage blocked: the ▲▼ then follow the first view of each visit */ }
}
/** A row whose rank changed between two answers of the same metric slides from its old place (transform only, 240ms) and its movement mark fades in (160ms) from
 * the same frame; only rows on screen move. Nothing moves on the first answer, on a row whose place did not change, or under reduced motion. Tops are read on every commit,
 * so opening a row's panel never counts as a move. A metric change remounts the rows.
 * `entryRef` is the panel's own flag: the first answer the panel draws plays the entrance (rows on screen at once, the others when they reach the screen); a period switch does not. */
function useRowMotion(order: readonly string[], values: readonly number[], ranks: readonly number[], memory: string, entryRef?: { current: boolean }) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const seen = useRef<Map<string, number> | null>(null);
  // Where each row stood when the visitor last looked, read once: a row that moved since then shows its ▲▼ for this visit.
  const [lastVisit] = useState(() => typeof window === "undefined" ? null : readSeen(memory));
  // Rows the server drew have no browser memory: the marks from it start after the page has taken over those rows.
  const hydrated = useHydrated();
  useLayoutEffect(() => {
    const before = seen.current;
    const now = new Map(order.map((key, i) => [key, values[i]!]));
    seen.current = now;
    if (!now.size) return;
    saveSeen(memory, { values: now, ranks: new Map(order.map((key, i) => [key, ranks[i]!])) });
    if (!before || reducedMotion()) return;
    for (const [key, value] of now) {
      if (!before.has(key) || before.get(key) === value) continue;
      const node = nodes.current.get(key);
      if (!node || !inView(node)) continue;
      const ink = node.querySelector<HTMLElement>("[data-score-highlight]");
      ink?.getAnimations?.().forEach(animation => animation.cancel());
      ink?.animate?.([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], 480);
    }
  });
  const pending = useRef(new Set<() => void>());
  useEffect(() => () => { for (const cleanup of pending.current) cleanup(); }, []);
  useLayoutEffect(() => {
    if (!entryRef || entryRef.current || !order.length) return;
    entryRef.current = true;
    if (reducedMotion()) return;
    const rows = order.map((key) => nodes.current.get(key)).filter((node): node is HTMLElement => !!node && typeof node.animate === "function");
    // Rows that reach the screen together come in together, top first; the step restarts for each group, so a row scrolled to later does not wait for its place number.
    const enter = (group: HTMLElement[]) => group.forEach((node, step) => {
      const delay = Math.min(step, 9) * ROW_STAGGER_MS;
      node.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: ENTER_MS, easing: ENTER_EASE, delay, fill: "backwards" });
      node.querySelector<HTMLElement>("[data-delta-cell]")?.animate([{ opacity: 0, transform: "scale(1.6)" }, { opacity: 1, transform: "scale(1)" }], { duration: MARK_MS, easing: "ease-out", delay: delay + ENTER_MS, fill: "backwards" });
    });
    const onScreen = (node: HTMLElement) => { const box = node.getBoundingClientRect(); return box.bottom > 0 && box.top < window.innerHeight; };
    const later = document.visibilityState === "visible" ? rows.filter((node) => !onScreen(node)) : rows;
    enter(rows.filter((node) => !later.includes(node)));
    if (!later.length || typeof IntersectionObserver !== "function") return;
    const waiting = new Set(later);
    const watch = new IntersectionObserver((entries) => {
      const arrived = rows.filter((node) => waiting.has(node) && entries.some((item) => item.target === node && item.isIntersecting));
      arrived.forEach((node) => { waiting.delete(node); watch.unobserve(node); });
      enter(arrived);
      if (!waiting.size) cleanup();
    });
    const cleanup = () => { watch.disconnect(); pending.current.delete(cleanup); };
    later.forEach((node) => watch.observe(node));
    pending.current.add(cleanup);
  });
  const tops = useRef(new Map<string, number>());
  const sorted = useRef(order.join("\n"));
  useLayoutEffect(() => {
    const signature = order.join("\n");
    const changed = signature !== sorted.current;
    sorted.current = signature;
    const before = tops.current;
    const after = new Map<string, number>();
    for (const [key, node] of nodes.current) after.set(key, node.offsetTop);
    tops.current = after;
    if (!changed || before.size === 0 || reducedMotion()) return;
    for (const [key, top] of after) {
      const was = before.get(key);
      const node = nodes.current.get(key);
      if (was === undefined || was === top || !node || typeof node.animate !== "function") continue;
      const cleanup = () => { watch?.disconnect(); pending.current.delete(cleanup); document.removeEventListener("visibilitychange", show); };
      const show = () => {
        if (!inView(node)) return;
        cleanup();
        node.animate([{ transform: `translateY(${was - top}px)` }, { transform: "translateY(0)" }], { duration: MOVE_MS, easing: "cubic-bezier(.2, 0, 0, 1)" });
        node.querySelector<HTMLElement>("[data-delta-cell]")?.animate([{ opacity: 0, transform: "scale(1.6)" }, { opacity: 1, transform: "scale(1)" }], { duration: MARK_MS, easing: "ease-out", fill: "backwards" });
      };
      const watch = inView(node) || typeof IntersectionObserver !== "function" ? null : new IntersectionObserver(show, { threshold: 0.6 });
      if (watch) { watch.observe(node); pending.current.add(cleanup); document.addEventListener("visibilitychange", show); } else show();
    }
  });
  const place = (key: string) => (node: HTMLElement | null) => { if (node) nodes.current.set(key, node); else nodes.current.delete(key); };
  /** Places gained (+) or lost (−) since the visitor last looked; 0 for a row they had not seen. */
  const movedSince = (key: string, rank: number) => { const was = hydrated ? lastVisit?.ranks.get(key) : undefined; return was === undefined ? 0 : was - rank; };
  return { place, movedSince };
}

/** /rankings' update line counts from the server's computedAt: seconds in tens below a minute, minutes below an hour, then (and for a stale day) the
 * Korean-time stamp `11. 09. 23:50`. The only relative time on the app; recorded as an exception in DESIGN.md. */
export function updatedAgoLabel(locale: AppLocale, computedAt: string, nowMs: number, stale = false) {
  const at = Date.parse(computedAt);
  if (Number.isNaN(at)) return null;
  const seconds = Math.max(0, Math.floor((nowMs - at) / 1000));
  if (!stale && seconds < 3600) return seconds < 60 ? rankingsText(locale, "rkUpdatedSec", [Math.floor(seconds / 10) * 10]) : rankingsText(locale, "rkUpdatedMin", [Math.floor(seconds / 60)]);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  return rankingsText(locale, "rkUpdatedStamp", [`${parts.month}. ${parts.day}. ${parts.hour}:${parts.minute}`]);
}
const AGO_TICK_MS = 10_000;
/** The current time, re-read every ten seconds while the page is visible; the timer stops when it is hidden, reads again at once when it is back, and ends on unmount. */
export function useNow(intervalMs = AGO_TICK_MS) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => { if (timer !== undefined) { clearInterval(timer); timer = undefined; } };
    const sync = () => {
      stop();
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      timer = setInterval(() => setNow(Date.now()), intervalMs);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { stop(); document.removeEventListener("visibilitychange", sync); };
  }, [intervalMs]);
  return now;
}

const CAPTION = { all: "rkCumulativeHearts", day: "rkGainDay", week: "rkGainWeek" } as const;
/** The list's caption by what it counts: stamps or points of fans, page likes of creators (20261222140000), else hearts. */
const CAPTIONS = { stamps: { all: "rkCumulativeStamps", day: "rkStampsDay", week: "rkStampsWeek" }, points: { all: "rkCumulativePoints", day: "rkPointsDay", week: "rkPointsWeek" }, likes: { all: "rkCumulativeLikes", day: "rkLikesDay", week: "rkLikesWeek" } } as const;
/** What the list counts (cumulative hearts, or hearts gained today / in seven days), then how old the snapshot is. */
const mileageCaptions: Record<AppLocale, readonly [string, string, string]> = {
  ko: ["누적 마일리지", "오늘 모은 마일리지", "7일간 모은 마일리지"],
  en: ["All-time miles", "Miles today", "Miles in 7 days"],
  mn: ["Нийт миль", "Өнөөдрийн миль", "7 хоногийн миль"],
  ja: ["累計マイル", "今日のマイル", "7日間のマイル"],
  "zh-Hans": ["累计里程", "今日里程", "7天内的里程"],
  "zh-Hant": ["累計里程", "今日里程", "7天內的里程"],
  es: ["Millas totales", "Millas de hoy", "Millas en 7 días"],
  id: ["Total mil", "Mil hari ini", "Mil dalam 7 hari"],
  vi: ["Tổng số dặm", "Số dặm hôm nay", "Số dặm trong 7 ngày"],
  th: ["ไมล์สะสม", "ไมล์วันนี้", "ไมล์ใน 7 วัน"],
  pt: ["Total de milhas", "Milhas de hoje", "Milhas em 7 dias"],
  fr: ["Miles cumulés", "Miles du jour", "Miles sur 7 jours"],
  ru: ["Всего миль", "Мили за сегодня", "Мили за 7 дней"],
};

function mileageCaption(locale: AppLocale, period: HomeRankingPeriod) {
  return mileageCaptions[locale][{ all: 0, day: 1, week: 2 }[period]];
}

export function MetricLine({ locale, computedAt, stale = false, period = "all", metric }: { locale: AppLocale; computedAt: string | null; stale?: boolean; period?: HomeRankingPeriod; metric?: RankingMetric }) {
  const mileage = useMileageDisplay();
  const now = useNow();
  // The age counts from this browser's clock, so a server-drawn line shows it only after the page has taken over.
  const hydrated = useHydrated();
  const text = hydrated && computedAt ? updatedAgoLabel(locale, computedAt, now, stale) : null;
  return <div className={styles.metricLine} data-metric-line="">
    <p className={styles.caption}><span>{metric === "points" && mileage ? mileageCaption(locale, period) : rankingsText(locale, metric === "stamps" || metric === "points" || metric === "likes" ? CAPTIONS[metric][period] : CAPTION[period])}</span>{text ? <><span aria-hidden="true">·</span><time dateTime={computedAt!}>{text}</time></> : null}</p>
  </div>;
}

/** The rank number (rolls like a calendar page when a later answer changes it) and, right after it, the movement triangle. Numbers first: the medal artwork is not here yet, so 1-3 read as numbers too (data-medal keeps the place for it).
 * The cell is one 28px column: the number right-aligned in its box, the triangle's slot after it (empty when the row did not move), so numbers line up whether or not a mark follows. */
function Rank({ rank, mark, delay }: { rank: number; mark?: ReactNode; delay: number }) {
  return <span className={styles.rankCell}><span className={styles.rank} data-medal={rank <= 3 ? rank : undefined}><RollingNumber value={rank} duration={ROLL_MS} easing={ROLL_EASE} delay={delay} /></span>{mark}</span>;
}

/** Rows at the live height while the first answer is read; only while a request is running. */
export function LoadingRows({ count }: { count: number }) {
  return <ol className={styles.rows} aria-busy="true">{Array.from({ length: count }, (_, i) => <li key={i} className={styles.item} data-row="fan-rank-loading" aria-hidden="true">
    <span className={styles.rowFace} data-loading=""><FanSkeleton width={20} height={18} /><FanSkeleton shape="circle" width={32} height={32} />
      <span className={styles.body}><FanSkeleton width="45%" height={15} /></span>
      <span className={styles.value}><FanSkeleton width={48} height={15} /></span></span>
  </li>)}</ol>;
}
/** The error holds the block's height; the retry keeps a 44px target. The highlight above it is not drawn. */
export function FailedRows({ locale, retry, rows }: { locale: AppLocale; retry: () => void; rows: number }) {
  return <div className={styles.state} data-rows={rows}><FanState inline compact kind="error" title={rankingsText(locale, "rkError")} actions={<FanAction variant="text" size="sm" className={styles.retry} onClick={retry}>{rankingsText(locale, "rkRetry")}</FanAction>} /></div>;
}
/** Nobody is ranked: one line in the block's height. */
export function EmptyRows({ locale, text }: { locale: AppLocale; text?: string }) {
  return <div className={styles.state}><p className={styles.emptyLine} role="status">{text ?? rankingsText(locale, "rkEmpty")}</p></div>;
}
/** A missing row keeps its rank number and a ring where the picture goes: no names, no values, no marks, no hidden ranks. */
function Placeholders({ from, to }: { from: number; to: number }) {
  return <>{Array.from({ length: Math.max(0, to - from) }, (_, i) => <li key={`p${i}`} className={styles.item} data-row="rank-placeholder" data-placeholder="" aria-hidden="true">
    <span className={styles.rowFace} data-placeholder=""><span className={styles.rankCell}><span className={styles.rank}>{from + i + 1}</span></span><span className={styles.ghost} /></span>
  </li>)}</>;
}

const heartIcon = (size: 16) => <FanIcon icon={Heart} size={size} filled className={styles.heart} />;
const short = (locale: AppLocale, n: number) => n >= 10000 ? n.toLocaleString(locale, { notation: "compact", maximumFractionDigits: 1 }) : n.toLocaleString(locale);

const unitMark = (metric: RankingMetric) => metric === "fans" ? null : <RankUnit unit={metric} />;

/** Today's gain next to the value: a positive whole count, and never on the Today period (there the value is that gain already). Zero, a missing day or a loss draws nothing. */
export const dayGainMark = (period: HomeRankingPeriod, dayGain: number | null | undefined) => period !== "day" && typeof dayGain === "number" && Number.isInteger(dayGain) && dayGain > 0 ? dayGain : undefined;

/** The right-hand number of a row: the metric's value, read by name (hearts, points, likes, fans), never from score alone. A zero is told, in the muted colour (GPT review 11/13: an inked 0 on most rows read as noise). Rolls like an odometer only when a later answer changes it (real values, never an invented increase); from 10,000 it is short (12.3K), the full number stays in the label. */
function Main({ locale, metric, value, delay, gain }: { locale: AppLocale; metric: RankingMetric; value: number; delay: number; gain?: number }) {
  const n = value.toLocaleString(locale);
  const gainText = gain ? `+${gain.toLocaleString(locale)}` : null;
  const base = metric === "hearts" ? rankingsText(locale, "rkHearts", [n]) : metric === "stamps" ? rankingsText(locale, "rkStamps", [n]) : metric === "points" ? formatMileage(value, locale) : metric === "likes" ? rankingsText(locale, "rkLikesCount", [n]) : rankingsText(locale, "rkJjinfanCount", [n]);
  const label = gain ? `${base}, ${rankingsText(locale, "rkTodayGain", [gain.toLocaleString(locale)])}` : base;
  const template = metric === "fans" ? rankingsText(locale, "rkJjinfanCount", ["\u0000"]) : "\u0000";
  const [before, after] = template.split("\u0000");
  return <span className={styles.main} aria-label={label} title={base} data-metric={metric} data-zero={value === 0 || undefined}>
    <span aria-hidden="true" className={styles.mainInner}>
      {gainText ? <FanText role="label" className={styles.gain} data-day-gain="" data-flash-target="gain">{gainText}</FanText> : null}
      {unitMark(metric)}{before?.trim() ? <span>{before.trim()}</span> : null}
      <span className={styles.flashBox} data-flash-target="value"><span className={styles.scoreHighlight} data-score-highlight="" /><RollingNumber value={value} format={(v) => v >= 10000 ? short(locale, v) : v.toLocaleString(locale)} className={styles.mainNumber} duration={ROLL_MS} easing={ROLL_EASE} delay={delay} /></span>{after?.trim() ? <span>{after.trim()}</span> : null}
    </span>
  </span>;
}

/** Rank movement as a small triangle right after the rank number (대표 11/11 19:0x): up in the accent, down in the muted blue, nothing when the day has no comparison, the row was not ranked then, or it did not move.
 * The shape and the colour carry the direction; the number of places is in the label for screen readers. */
function rowDelta(locale: AppLocale, delta: number | null, comparable: boolean) {
  if (!comparable || !delta) return null;
  const label = delta > 0 ? rankingsText(locale, "rkDeltaUp", [delta]) : rankingsText(locale, "rkDeltaDown", [-delta]);
  return <span className={styles.delta} data-direction={delta > 0 ? "up" : "down"} data-delta-cell role="img" aria-label={label}>
    <svg aria-hidden="true" width="7" height="6" viewBox="0 0 10 8"><path d={delta > 0 ? "M5 0 10 8H0z" : "M5 8 0 0h10z"} fill="currentColor" /></svg>
  </span>;
}

/** The built-day movement when the answer has one; otherwise the places gained or lost since the visitor last looked at this list. */
const visitDelta = (locale: AppLocale, delta: number | null, comparable: boolean, moved: number) => comparable && delta !== null ? rowDelta(locale, delta, true) : rowDelta(locale, moved, true);

/** The way to first place, computed from the list itself: null on the first row (nothing to reach); 0 when tied. It opens with the row, never in the line. */
const gapToFirst = (first: boolean, value: number, top: number) => first ? null : Math.max(0, top - value);

/** The row: one button over the whole 48px line (`.toggle`, an overlay: the touch target is the row) and the visible line above it. The line lets clicks through to the button. A closed row opens
 * wherever it is tapped (대표 11/13 04:35: the tap opens the row, not the profile); only an opened row's picture and name are a link of their own (`NameTarget`). The panel (if open) follows inside the same item. */
function RowToggle({ label, name, panelId, open, onToggle }: { label: string; name: string; panelId: string; open: boolean; onToggle: () => void }) {
  return <FanAction variant="text" className={styles.toggle} ariaLabel={label} sourcePart={name} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={onToggle} />;
}
type RowFaceProps = { children: ReactNode } & (
  | { href: string }
  | { open: boolean; me?: boolean; kind: RankingsTab }
);

export function RowFace(props: RowFaceProps) {
  if ("href" in props) return <Link className={styles.rowFace} href={props.href}>{props.children}</Link>;
  const { open, me, kind, children } = props;
  return <span className={styles.rowFace} data-kind={kind} data-me={me || undefined}>
    {children}
    <FanIcon icon={open ? ChevronUp : ChevronDown} size={16} className={styles.chevron} />
  </span>;
}
/** The picture and the name together: on an opened row, a fan's profile (signed in: opens the profile window; signed out: the way to sign in) or a creator's fan page. A closed row, or a row with no profile
 * to open (no reference), draws them as plain content, so the tap reaches the row's own button. */
function NameTarget({ active, label, name, href, onOpen, children }: { active: boolean; label: string; name: string; href?: string; onOpen?: () => void; children: ReactNode }) {
  if (!active) return <span className={styles.profile}><span>{children}</span></span>;
  if (href) return <FanAction variant="text" className={styles.profile} href={href} ariaLabel={label} sourcePart={name}>{children}</FanAction>;
  if (onOpen) return <FanAction variant="text" className={styles.profile} ariaLabel={label} sourcePart={name} onClick={onOpen}>{children}</FanAction>;
  return <span className={styles.profile}><span>{children}</span></span>;
}
/** 크리에이터 본인이 지금 자기 팬페이지에 들어와 있으면(대표 11/19 20:35) 이름 옆 핑크 태그. 점의 고리가 세 번 퍼지고 멈춘다. */
const OnlineMark = ({ locale }: { locale: AppLocale }) => <FanTag tone="fan" icon={<span className={styles.onlineDot} aria-hidden="true" />}>{chatCopy(locale).online}</FanTag>;
const LiveMark = ({ locale, name }: { locale: AppLocale; name: string }) => <span className={styles.live} role="img" aria-label={rankingsText(locale, "rkCreatorLive", [name])} data-source-part={name}><span className={styles.liveDot} aria-hidden="true" />LIVE</span>;


const fanValue = (row: HomeFanRankingRow, metric: RankingMetric) => (metric === "stamps" ? row.score : metric === "points" ? row.points ?? row.score : row.hearts ?? row.score) ?? 0;
/** Places in list order, 1, 2, 3 … with no shared place (대표 11/13 04:34: "1, 2, 2, 2" read as broken). The server already orders equal scores (who reached the score first, then id); the list keeps that order. */
export const listPlaces = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);
const fanKey = (row: HomeFanRankingRow, index: number, rows: readonly HomeFanRankingRow[]) =>
  rows.findIndex((other) => other.nickname === row.nickname) === index ? `n:${row.nickname}` : `r:${row.rank}`;

/** Fans: nickname, movement and the metric's value on one line; the row opens a panel. `fill` keeps the block at that many rows with placeholders. */
export function FanRows({ locale, ranking, metric, show, fill, scope, guest = false, period = "all", entryRef, cycle }: { locale: AppLocale; ranking: HomeFanRanking; guest?: boolean; metric: HomeFanMetric; show?: number; fill?: number; scope: string; period?: HomeRankingPeriod; entryRef?: { current: boolean }; cycle?: RowCycle }) {
  const [person, setPerson] = useState<ProfileModalPerson | null>(null);
  const shown = show === undefined ? ranking.rows : ranking.rows.slice(0, show);
  const ranks = listPlaces(shown.length);
  const keys = shown.map((row, i) => fanKey(row, i, shown));
  const { openKey, toggle, listRef, holdProps, autoOpen } = useRankExpand(cycle ? { keys: keys.slice(0, CYCLE_ROWS), firstDelayMs: cycle.firstDelayMs } : undefined);
  const { place, movedSince } = useRowMotion(keys, shown.map((row) => fanValue(row, metric)), ranks, `fans:${metric}:${period}`, entryRef);
  const top = ranking.rows[0] ? fanValue(ranking.rows[0], metric) : 0;
  const accentFirst = !guest && !ranking.me;
  const days = ranking.weekGainDays ?? 0;
  const loginHref = guest ? String(fanLoginHref(locale, `/?locale=${locale}`)) : undefined;
  return <><ol className={styles.rows} ref={listRef} {...holdProps}>{shown.map((row, i) => {
    const id = `rank-${scope}-fans-${row.rank}`;
    const open = openKey === keys[i];
    const value = fanValue(row, metric);
    const hidesValue = metric === "stamps" && !row.isMe && (period !== "all" || row.score === null);
    const displayRank = ranks[i]!;
    const ref = row.profileRef;
    const totals = fanStats(locale, row, metric);
    const gap = row.isMe && i > 0 ? ranking.me?.gapToFirst ?? gapToFirst(false, value, top) : null;
    const summary = metric === "stamps" ? [
      totals.find(cell => cell.key === "tier") ?? { key: "tier", label: rankingsText(locale, "rkPanelTier"), value: "—" },
      { key: "favorite", label: rankingsText(locale, "rkPanelFavorite"), value: row.favorite?.name ?? "—", icon: row.favorite && <CreatorAvatar slug={row.favorite.slug} src={row.favorite.imageUrl} photos={undefined} size={16}/>, ...(row.favorite ? { href: creatorHomeHref(row.favorite.slug, locale) } : {}) },
      { key: "tickets", label: rankingsText(locale, "rkPanelTickets"), value: row.tickets?.toLocaleString(locale) ?? "—", unit: "tickets" as const },
      // 제보 197331: the row's number again under a word, so the stamp mark is named once. Same value and same hiding as the row (12/03 196844: another fan's count shows only on the all-time list).
      { key: "stamps", label: rankingsText(locale, "rkPanelFanStamps"), value: hidesValue ? "—" : value.toLocaleString(locale), unit: "stamps" as const },
    ] : totals;
    const detail = metric === "stamps" ? [
      ...summary,
      { key: "attendance", label: rankingsText(locale, "rkPanelAttendance"), value: row.attendanceDays?.toLocaleString(locale) ?? "—" },
      { key: "posts", label: rankingsText(locale, "rkPanelPosts"), value: row.posts?.toLocaleString(locale) ?? "—" },
      ...(row.isMe ? [
        { key: "today", label: rankingsText(locale, "rkPanelToday"), value: row.dayGain },
        { key: "week", label: rankingsText(locale, "rkPanelRecent", [days]), value: row.weekGain },
        { key: "gap", label: rankingsText(locale, "rkPanelGap"), value: gap },
      ].flatMap(cell => typeof cell.value === "number" ? [{ ...cell, value: cell.value.toLocaleString(locale) }] : []) : []),
    ] : undefined;
    return <li key={keys[i]} ref={place(keys[i]!)} id={id} className={styles.item} data-row="fan-rank" data-kind="fans" data-tint={((accentFirst && i === 0) || row.isMe || open) || undefined} data-me={row.isMe || undefined} data-auto-open={(open && autoOpen) || undefined} aria-current={row.isMe || undefined}>
      <RowToggle label={`${rankingsText(locale, "rkRank", [displayRank.toLocaleString(locale)])} ${row.nickname}`} name={row.nickname} panelId={`${id}-panel`} open={open} onToggle={() => toggle(keys[i]!)} />
      <RowFace open={open} me={row.isMe} kind="fans">
        <Rank rank={displayRank} delay={rowDelay(i)} mark={visitDelta(locale, row.delta, ranking.comparable, movedSince(keys[i]!, displayRank))} />
        <NameTarget
          active={open}
          name={row.nickname}
          label={`${row.nickname}, ${rankingsText(locale, guest ? "rkLoginProfile" : "rkViewProfile")}`}
          href={loginHref}
          onOpen={!guest && ref ? () => setPerson({ ref, nickname: row.nickname, avatarUrl: null, tier: row.tier, rankingStats: detail }) : undefined}>
          <span className={styles.avatar} data-first={(accentFirst && i === 0) || undefined}><Avatar tier={row.tier} avatar={fanAvatar(row.characterId)} imageUrl={null} label="" size={28} /></span>
          <span className={styles.body}>
            <span className={styles.nameLine}><span className={styles.name} title={row.nickname} data-source-text="">{row.nickname}</span><AuthorTierBadge tier={row.tier} stageKey={row.stage} locale={locale} /></span>
          </span>
        </NameTarget>
        <span className={styles.value}>{hidesValue ? null : <Main locale={locale} metric={metric} value={value} delay={rowDelay(i)} gain={dayGainMark(period, metric === "stamps" && !row.isMe ? null : row.dayGain)} />}</span>
      </RowFace>
      {open ? <RankRowPanel id={`${id}-panel`} kind="fan" row={row} days={days} locale={locale} gap={gapToFirst(i === 0 && ranking.rows[0] === row, value, top)} unit={metric === "stamps" || metric === "points" ? metric : "hearts"} extra={summary} /> : null}
    </li>;
  })}{fill ? <Placeholders from={shown.length} to={fill} /> : null}</ol>{person && !guest ? <ProfileModal person={person} locale={locale} onClose={() => setPerson(null)} /> : null}</>;
}

const creatorValue = (row: HomeCreatorRankingRow, metric: RankingMetric) => metric === "fans" ? row.fans ?? row.score : metric === "likes" ? row.likes ?? row.score : row.hearts;
/** A stat the opened row adds (대표 11/11 01:55): only a real, non-zero count; zero and a missing value leave the cell out. */
const statCell = (locale: AppLocale, key: string, label: string, value: number | null | undefined, unit: RankUnitKind) =>
  typeof value === "number" && value > 0 ? [{ key, label, value: value.toLocaleString(locale), unit }] : [];
/** Every fan row's totals, first in the opened row (사용자 11/12 12:35): the grade (the badge the app uses for it and its name in the viewer's language), then — on the stamp and points lists — entry tickets,
 * check-in days and posts. A total the answer does not have, or that is zero, leaves its cell out. */
const countCell = (locale: AppLocale, key: string, label: string, value: number | null | undefined) =>
  typeof value === "number" && value > 0 ? [{ key, label, value: value.toLocaleString(locale) }] : [];
const fanStats = (locale: AppLocale, row: HomeFanRankingRow, metric: RankingMetric) => [
  ...(row.tier ? [{ key: "tier", label: rankingsText(locale, "rkPanelTier"), value: row.stage ? fanStageLabel(locale, { tier: row.tier, subdivision: fanStageKeySubdivision(row.stage) }) : levelLabel(locale, row.tier), icon: <FanTierBadge tier={row.tier} stageKey={row.stage} locale={locale} size={16} /> }] : []),
  ...(metric === "stamps" || metric === "points" ? [
    ...statCell(locale, "tickets", rankingsText(locale, "rkPanelTickets"), row.tickets, "tickets"),
    ...countCell(locale, "attendance", rankingsText(locale, "rkPanelAttendance"), row.attendanceDays),
    ...countCell(locale, "posts", rankingsText(locale, "rkPanelPosts"), row.posts),
  ] : []),
];

/** Creators by likes (대표 11/26 22:17 "패스포트 발급 100, 누적 스탬프 500, 찐팬 인증 10"): passports issued, stamps issued all time and 찐팬 인증 in that order — the large counts first —
 * in place of 찐팬 hearts and the 찐팬 head count, then all-time likes when the list counts a period. The platforms' follower counts follow on their own line (RankRowPanel, confirmed counts only). */
const creatorStats = (locale: AppLocale, row: HomeCreatorRankingRow, metric: RankingMetric, period: HomeRankingPeriod) => metric === "likes"
  ? [
    ...countCell(locale, "passports", rankingsText(locale, "rkPanelPassports"), row.stats?.passports),
    ...countCell(locale, "stamps", rankingsText(locale, "rkPanelStamps"), row.stats?.stamps),
    ...countCell(locale, "proofs", rankingsText(locale, "rkPanelProofs"), row.stats?.proofs),
    ...(period === "all" ? [] : statCell(locale, "totalLikes", rankingsText(locale, "rkPanelTotalLikes"), row.totalLikes, "likes")),
  ] : [];

/** Creators: name, movement (and LIVE and the 찐팬 100 challenge tag where they apply) and the metric's value on one line; the row opens a panel whose action goes to the page. */
export function CreatorRows({ locale, ranking, metric, show, fill, scope, challengeTag = false, guest = false, period = "all", entryRef, cycle }: { locale: AppLocale; ranking: HomeCreatorRanking; guest?: boolean; metric: HomeCreatorMetric; show?: number; fill?: number; scope: string; challengeTag?: boolean; period?: HomeRankingPeriod; entryRef?: { current: boolean }; cycle?: RowCycle }) {
  const shown = show === undefined ? ranking.rows : ranking.rows.slice(0, show);
  const { openKey, toggle, listRef, holdProps, autoOpen } = useRankExpand(cycle ? { keys: shown.slice(0, CYCLE_ROWS).map((row) => row.slug), firstDelayMs: cycle.firstDelayMs } : undefined);
  const ranks = listPlaces(shown.length);
  const { place, movedSince } = useRowMotion(shown.map((row) => row.slug), shown.map((row) => creatorValue(row, metric)), ranks, `creators:${metric}:${period}`, entryRef);
  const top = ranking.rows[0] ? creatorValue(ranking.rows[0], metric) : 0;
  const accentFirst = !guest;
  const days = ranking.weekGainDays ?? 0;
  const online = useOnlineCreators(shown.map((row) => row.slug));
  return <ol className={styles.rows} ref={listRef} {...holdProps}>{shown.map((row, i) => {
    const id = `rank-${scope}-creators-${row.rank}`;
    const open = openKey === row.slug;
    const value = creatorValue(row, metric);
    const displayRank = ranks[i]!;
    return <li key={row.slug} ref={place(row.slug)} id={id} className={styles.item} data-row="creator-rank" data-kind="creators" data-tint={((accentFirst && i === 0) || open) || undefined} data-auto-open={(open && autoOpen) || undefined}>
      <RowToggle label={`${rankingsText(locale, "rkRank", [displayRank.toLocaleString(locale)])} ${row.name}`} name={row.name} panelId={`${id}-panel`} open={open} onToggle={() => toggle(row.slug)} />
      <RowFace open={open} kind="creators">
        <Rank rank={displayRank} delay={rowDelay(i)} mark={visitDelta(locale, row.delta, ranking.comparable, movedSince(row.slug, displayRank))} />
        <NameTarget active={open} name={row.name} label={`${row.name}, ${rankingsText(locale, "rkGoFanpage")}`} href={creatorHomeHref(row.slug, locale)}>
          <span className={styles.avatar} data-first={(accentFirst && i === 0) || undefined}><CreatorAvatar slug={row.slug} src={row.imageUrl} size={28} photos={undefined} /></span>
          <span className={styles.body}>
            <span className={styles.nameLine}><span className={styles.name} title={row.name} translate="no" data-user-content="">{row.name}</span>
              {row.liveNow ? <LiveMark locale={locale} name={row.name} /> : null}
              {online.has(row.slug) ? <OnlineMark locale={locale} /> : null}
              {challengeTag && row.challenge ? <FanTag tone="fan" className={styles.challenge}>{rankingsText(locale, "jjTag")}</FanTag> : null}</span>
          </span>
        </NameTarget>
        <span className={styles.value}><Main locale={locale} metric={metric} value={value} delay={rowDelay(i)} gain={dayGainMark(period, row.dayGain)} /></span>
      </RowFace>
      {open ? <RankRowPanel id={`${id}-panel`} kind="creator" row={row} days={days} locale={locale} gap={gapToFirst(i === 0 && ranking.rows[0] === row, value, top)} unit={metric === "likes" ? "likes" : "hearts"} extra={creatorStats(locale, row, metric, period)} /> : null}
    </li>;
  })}{fill ? <Placeholders from={shown.length} to={fill} /> : null}</ol>;
}

/** Bottom bar above the tab bar, one height on every state: my rank in the chosen metric, or (signed out) the way to sign in. */
export function Foot({ children }: { children: ReactNode }) {
  return <div className={styles.foot} data-ranking-foot="">{children}</div>;
}
export function MyRank({ locale, ranking, metric }: { locale: AppLocale; ranking: HomeFanRanking; metric: HomeFanMetric }) {
  const me = ranking.me;
  if (!me) return null;
  const value = metric === "stamps" ? me.score : metric === "points" ? me.points ?? me.score : me.hearts ?? me.score;
  const listed = ranking.rows.findIndex(row => row.isMe);
  const displayRank = listed >= 0 ? listed + 1 : me.rank;
  const first = ranking.rows[0];
  const gap = me.gapToFirst ?? (first ? fanValue(first, metric) - value : 0);
  return <p className={styles.me} role="status"><span className={styles.meLabel}>{rankingsText(locale, "rkMyRank")}</span>
    <>
      <strong className={styles.meRank}>{rankingsText(locale, "rkRank", [displayRank.toLocaleString(locale)])}</strong>
      <span className={styles.meValue}>
        {metric === "stamps"
          ? <span className={styles.meHearts} aria-label={rankingsText(locale, "rkStamps", [value.toLocaleString(locale)])}><RankUnit unit="stamps" /><span aria-hidden="true">{short(locale, value)}</span></span>
          : metric === "points"
          ? <span className={styles.meHearts} aria-label={formatMileage(value, locale)}><RankUnit unit="points" /><span aria-hidden="true">{short(locale, value)}</span></span>
          : <span className={styles.meHearts} aria-label={rankingsText(locale, "rkHearts", [value.toLocaleString(locale)])}>{heartIcon(16)}<span aria-hidden="true">{short(locale, value)}</span></span>}
        <span className={styles.dot} aria-hidden="true">·</span>
        <span className={styles.meGap}>{displayRank === 1 ? rankingsText(locale, "rkIsFirst") : gap <= 0 ? rankingsText(locale, "rkTiedFirst") : rankingsText(locale, "rkToFirst", [short(locale, gap)])}</span>
      </span>
    </></p>;
}
