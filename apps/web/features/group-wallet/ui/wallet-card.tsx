"use client";
import { formatMileage } from "@/i18n/format-mileage";
import { RewardIcon } from "@/components/fan-ui/reward-icon";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import type { ReactNode } from "react";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanLockedValue } from "@/components/fan-ui/fan-locked-value";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { POINT_COIN_SRC } from "@/features/dukjil/ui/earn-badge";
import type { AppLocale } from "@/i18n/locales";
import { useMileageDisplay } from "@/i18n/mileage-display";
import { walletCopy, walletHelpCopy } from "./copy";
import { HelpHint } from "./help-hint";
import styles from "./wallet-card.module.css";

export type WalletCardBalances = { points: number; tickets: number; pointCost: number };
/** `missing`: the balance read failed; the slot shows a dash and the screen shows the failure elsewhere. */
export type Slot = "loading" | "locked" | "missing" | number;

/** From 10,000 the MY card shows the short form (1.2만, 12K; exact numbers stay in 덕질) so three numbers fit one line at 390. */
const COMPACT_FROM = 10_000;
function Value({ locale, slot, unit, coin = false, mileage = false, compact = false, delta = 0, className = styles.value }: { locale: AppLocale; slot: Slot; unit?: string; coin?: boolean; mileage?: boolean; compact?: boolean; delta?: number; className?: string }) {
  const showMileageCoin = useMileageDisplay() && mileage;
  if (slot === "loading") return <dd className={className}><FanSkeleton width={72} height={32} /></dd>;
  if (slot === "locked") return <dd className={className}><FanLockedValue locale={locale} /></dd>;
  if (slot === "missing") return <dd className={className}>—</dd>;
  const isCompact = compact && slot >= COMPACT_FROM;
  const number = isCompact
    ? new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 0 }).format(slot)
    : slot.toLocaleString(locale);
  // 대표 11/29 195363: beside the coin only the number shows; the unit stays in the spoken name.
  const withCoin = coin || showMileageCoin;
  const spokenAmount = mileage && (withCoin || isCompact) ? formatMileage(slot, locale) : undefined;
  // 제보 199427: the net change over the last 24 hours, as the rankings' triangle and a small number. Nothing when it is 0 or unknown.
  // The spoken name carries the exact signed number; from 10,000 the shown number takes the short form so it stays on the number's line at 390.
  const signedDelta = delta ? `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString(locale)}` : undefined;
  const shownDelta = Math.abs(delta) >= COMPACT_FROM ? new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(delta)) : Math.abs(delta).toLocaleString(locale);
  return <dd className={className} aria-label={spokenAmount && signedDelta ? `${spokenAmount}, ${signedDelta}` : spokenAmount}>
    {withCoin && <img className={showMileageCoin ? styles.mileageCoin : undefined} src={POINT_COIN_SRC} width={20} height={20} alt="" aria-hidden="true" />}
    {number}
    {mileage
      ? !withCoin && <span className={styles.unit}>{formatMileage(slot, locale, "auto", "unit")}</span>
      : unit && <span className={styles.unit}>{unit}</span>}
    {signedDelta && <span className={styles.delta} data-points-delta={delta > 0 ? "up" : "down"}>
      <svg aria-hidden="true" width="7" height="6" viewBox="0 0 10 8"><path d={delta > 0 ? "M5 0 10 8H0z" : "M5 8 0 0h10z"} fill="currentColor" /></svg>
      {shownDelta}
    </span>}
  </dd>;
}

/** Two balance cells: points with the coin, group tickets. */
export function WalletBalances({ locale, points, tickets, summary = false, pointsDelta }: { locale: AppLocale; points: Slot; tickets: Slot; summary?: boolean; pointsDelta?: number }) {
  const w = walletCopy(locale), h = walletHelpCopy(locale, useMileageDisplay());
  const ticketLabel = locale === "ko" ? (summary ? "보유 응모권" : "응모권") : w.tickets;
  const showTicketHistory = summary && typeof tickets === "number" && tickets > 0;
  return <dl className={styles.balances} data-summary={summary || undefined}>
    <div className={styles.balance} data-summary="points"><dt className={styles.label}><span>{w.points}</span>{!summary && <HelpHint label={h.label} text={h.points} />}</dt><Value locale={locale} slot={points} mileage coin delta={pointsDelta} /></div>
    <div className={styles.balance}><dt className={styles.label}><RewardIcon kind="ticket" alt="" width={20} height={20} />{showTicketHistory ? <Link className={styles.ticketHistory} data-held-tickets href={`/my/raffles?locale=${locale}`}>{ticketLabel}</Link> : <span>{ticketLabel}</span>}{!summary && <HelpHint label={h.label} text={h.tickets} />}</dt><Value locale={locale} slot={tickets} unit={locale === "ko" ? "장" : undefined} /></div>
  </dl>;
}

export type WalletCardState =
  | { kind: "loading" }
  | { kind: "guest"; action: ReactNode }
  | { kind: "failed"; retry?: () => void }
  | ({ kind: "ready" } & WalletCardBalances);

/** MY 내 지갑 (B13): points, tickets and hearts as three numbers in one fixed-height card; the whole card is one link (signed in: the 덕질 wallet, signed out: login).
 *  No exchange here: exchanging starts only in the 덕질 wallet card. Loading, signed-out, zero and failed balances keep the same 132px. */
export function WalletCard({ locale, state, title, href, className }: { locale: AppLocale; state: WalletCardState; hearts: Slot; title: string; href: string; className?: string }) {
  const w = walletCopy(locale);
  const points: Slot = state.kind === "ready" ? state.points : state.kind === "guest" ? "locked" : state.kind === "loading" ? "loading" : "missing";
  const tickets: Slot = state.kind === "ready" ? state.tickets : points;
  const cells: [string, Slot, string | undefined][] = [[w.points, points, undefined], [w.tickets, tickets, locale === "ko" ? "장" : undefined]];
  return <Link href={href as Route} className={[styles.my, className].filter(Boolean).join(" ")} data-wallet-card="my" aria-label={title}>
    <span className={styles.myHead}><FanHeading as="h2">{title}</FanHeading><span aria-hidden="true">›</span></span>
    <dl className={styles.myBalances}>{cells.map(([label, slot, unit], index) => <div key={label} className={styles.myCell}><dt className={styles.label}>{label}</dt><Value locale={locale} slot={slot} unit={unit} mileage={index === 0} compact className={styles.myValue} /></div>)}</dl>
  </Link>;
}
