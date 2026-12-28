"use client";
import { formatMileage } from "@/i18n/format-mileage";
import { REWARD_ICON_SRC } from "@/components/fan-ui/reward-icon";

import { GROUP_WALLET_CHANGED_EVENT } from "@/features/groups/ui/wallet-events";
import type { AppLocale } from "@/i18n/locales";
import { closeFanToast, showFanToast } from "./fan-toast";
import styles from "./reward-celebration.module.css";

/** Same coin as `EarnBadge` (features/dukjil/ui/earn-badge.tsx). */
const POINT_COIN_SRC = REWARD_ICON_SRC.point;

/**
 * 261107-2 D8. The one way the app says "you earned something": a coin badge pops up from where the fan acted and the shared
 * toast reads "+20P · 스탬프 1". Any screen calls it right after the server confirms a grant.
 *
 *   celebrateReward({ locale, points: 20, stamps: 1, anchor: event.currentTarget, label: "글쓰기 미션 완료" })
 *
 * - `points` / `stamps`: what the server granted (0 or missing parts are left out; nothing granted → nothing happens).
 * - `anchor`: the element the fan pressed; the badge rises from its top centre. Without it the badge rises mid-screen.
 * - `label`: optional second line (what was completed). Never a sentence of explanation.
 * - A grant of points or stamps also fires `GROUP_WALLET_CHANGED_EVENT`, so the header chip rolls to the server balance.
 * - Grants within 1.2 s add up into one badge and one toast (a like right after a comment says "+4P", not two toasts).
 * - prefers-reduced-motion: no movement; the badge appears in place and fades, the toast is the same.
 * A full-screen stamp moment (D3) runs its own artwork and then calls this for the toast.
 */
export type RewardCelebration = Readonly<{ locale: AppLocale; points?: number; stamps?: number; affinity?: { amount: number; text: string }; label?: string; anchor?: Element | null;
  /** The amounts are already a running total of close grants (usePointRewardBurst merges on its own); replace instead of adding. */
  total?: boolean }>;

export const REWARD_MERGE_MS = 1200;
const BADGE_MS = 900;

const unit: Record<AppLocale, { stamps: (n: string, count: number) => string }> = {
  ko: { stamps: n => `스탬프 ${n}` },
  mn: { stamps: n => `Тамга ${n}` },
  en: { stamps: (n, c) => `${n} ${c === 1 ? "stamp" : "stamps"}` },
  ja: { stamps: n => `スタンプ ${n}` },
  "zh-Hans": { stamps: n => `印章 ${n}` },
  "zh-Hant": { stamps: n => `印章 ${n}` },
  es: { stamps: (n, c) => `${n} ${c === 1 ? "sello" : "sellos"}` },
  id: { stamps: n => `${n} stempel` },
  vi: { stamps: n => `${n} con dấu` },
  th: { stamps: n => `ตราประทับ ${n}` },
  pt: { stamps: (n, c) => `${n} ${c === 1 ? "carimbo" : "carimbos"}` },
  fr: { stamps: (n, c) => `${n} ${c === 1 ? "tampon" : "tampons"}` },
  ru: { stamps: n => `Штампы: ${n}` },
};

/** "+20P · 스탬프 1", "+20P", "스탬프 1", or "" when nothing was granted. */
export function rewardSummary(locale: AppLocale, points = 0, stamps = 0) {
  const u = unit[locale] ?? unit.en, parts: string[] = [];
  if (points > 0) parts.push(formatMileage(points, locale, "always"));
  if (stamps > 0) parts.push(u.stamps(stamps.toLocaleString(locale), stamps));
  return parts.join(" · ");
}

let merged: { points: number; stamps: number; affinity?: RewardCelebration["affinity"]; at: number; toastId: string } | null = null;

export function celebrateReward({ locale, points = 0, stamps = 0, affinity, label, anchor, total: alreadyTotal = false }: RewardCelebration) {
  const p = Number.isFinite(points) && points > 0 ? Math.floor(points) : 0, s = Number.isFinite(stamps) && stamps > 0 ? Math.floor(stamps) : 0;
  const gain = affinity && Number.isFinite(affinity.amount) && affinity.amount > 0 ? affinity : undefined;
  if (!p && !s && !gain) return;
  // The server already paid: every header, wallet card and stat reads the balance again (screens that paid through a plain fetch never told them).
  if (p || s) window.dispatchEvent(new Event(GROUP_WALLET_CHANGED_EVENT));
  const now = Date.now(), joined = merged && now - merged.at <= REWARD_MERGE_MS ? merged : null;
  const total = alreadyTotal ? { points: p, stamps: s } : { points: (joined?.points ?? 0) + p, stamps: (joined?.stamps ?? 0) + s };
  if (joined?.toastId) closeFanToast(joined.toastId);
  const heart = gain ?? joined?.affinity;
  const title = [rewardSummary(locale, total.points, total.stamps), heart?.text].filter(Boolean).join(" · ");
  const toastId = showFanToast({ title, description: label, tone: "success" });
  merged = { ...total, affinity: heart, at: now, toastId };
  // The badge is the point badge of the whole app (coin + "+20"); a stamp-only grant shows its words instead.
  if (heart) popBadge(`+${heart.amount.toLocaleString(locale)}`, false, anchor, false, true);
  // 동전 옆은 숫자만(대표 11/29 195363). 단위는 같이 뜨는 알림 문구가 말한다.
  else popBadge(total.points > 0 ? `+${total.points.toLocaleString(locale)}` : title, total.points > 0, anchor);
}

/** The other half of `celebrateReward`: points the fan just spent (게임 추가 판). Same toast and coin badge, but the quoted debit and the badge sinks
 * instead of rising, so a spend never reads like a grant. Call it right after the server confirms the spend. */
export function celebrateSpend({ locale, points, label, anchor }: Readonly<{ locale: AppLocale; points: number; label?: string; anchor?: Element | null }>) {
  const p = Number.isFinite(points) && points > 0 ? Math.floor(points) : 0;
  if (!p) return;
  window.dispatchEvent(new Event(GROUP_WALLET_CHANGED_EVENT));
  showFanToast({ title: formatMileage(-p, locale), description: label, duration: 2800 });
  popBadge(formatMileage(-p, locale), true, anchor, true);
}

function popBadge(text: string, coin: boolean, anchor?: Element | null, spend = false, heart = false) {
  if (typeof document === "undefined") return;
  document.querySelectorAll(`[data-reward-badge]`).forEach(node => node.remove());
  const badge = document.createElement("span");
  badge.className = styles.badge;
  badge.setAttribute("data-reward-badge", "");
  // Screens and their tests already look for this name; it now marks the one shared badge.
  badge.setAttribute("data-testid", "point-reward-burst");
  badge.setAttribute("aria-hidden", "true");
  if (spend) badge.dataset.spend = "";
  if (heart) badge.dataset.affinity = "";
  if (coin || heart) {
    const image = document.createElement("img");
    image.src = heart ? REWARD_ICON_SRC.heart : POINT_COIN_SRC; image.width = 20; image.height = 20; image.alt = "";
    badge.append(image);
  }
  const amount = document.createElement("span");
  amount.textContent = text;
  badge.append(amount);
  const rect = anchor?.getBoundingClientRect();
  if (rect && rect.width + rect.height > 0) {
    badge.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    badge.style.top = `${Math.round(Math.max(rect.top, 48))}px`;
  } else {
    badge.dataset.centered = "";
  }
  const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) badge.dataset.reduced = "";
  document.body.append(badge);
  window.setTimeout(() => badge.remove(), spend || reduced ? BADGE_MS * 2 : BADGE_MS);
}

/** Tests only. */
export function resetRewardCelebration() { merged = null; }
