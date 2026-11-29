"use client";
import { formatMileage } from "@/i18n/format-mileage";
import { RewardIcon, REWARD_ICON_SRC } from "@/components/fan-ui/reward-icon";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { ArrowDown, SquarePlay } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import type { AnimationEvent } from "react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { BottomSheet, Dialog } from "@/components/ui/overlay/accessible-overlay";
import { useFanWide } from "@/components/fan-ui/fan-dialog";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanLockedValue } from "@/components/fan-ui/fan-locked-value";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { dukjilText } from "@/features/dukjil/ui/dukjil-copy";
import type { AppLocale } from "@/i18n/locales";
import { GROUP_WALLET_POINT_COST } from "@/server/group-wallet/domain";
import { walletCopy } from "./copy";
import type { WalletCardState } from "./wallet-card";
import { rewardedAdUnit } from "./google-rewarded-ad";
import { StanExchange } from "./stan-exchange";
import { rewardedExchangeCopy } from "./rewarded-copy";
import { usePendingExchange } from "./use-pending-exchange";
import styles from "./stan-wallet.module.css";

const WALLET_ASSETS = { coin: REWARD_ICON_SRC.point, ticket: REWARD_ICON_SRC.ticket, heart: REWARD_ICON_SRC.heart, stamp: REWARD_ICON_SRC.stamp } as const;

export type StanSlot = "loading" | "locked" | "missing" | number;

function Value({ locale, slot, unit }: { locale: AppLocale; slot: StanSlot; unit?: ReactNode }) {
  if (slot === "loading") return <FanSkeleton width={48} height={28} />;
  if (slot === "locked") return <FanLockedValue locale={locale} />;
  if (slot === "missing") return <span>—</span>;
  return <FanNumber size="lg" value={slot} countUp locale={locale} unit={unit} className={styles.number} />;
}

/** True once a balance moves from one number to another (an exchange, a claim), until the cell's highlight ends. Loading → number never flashes. */
function useBalanceFlash(slot: StanSlot): [boolean, (event: AnimationEvent) => void] {
  const [flash, setFlash] = useState(false);
  const previous = useRef(slot);
  useEffect(() => {
    const before = previous.current;
    previous.current = slot;
    if (typeof before === "number" && typeof slot === "number" && before !== slot) setFlash(true);
  }, [slot]);
  // Only the cell's own highlight ends it, not an animation inside the cell (a skeleton, a number pulse).
  return [flash, (event) => { if (event.target === event.currentTarget) setFlash(false); }];
}

/** The ad unit comes from a meta tag in the browser; the server render never has it, so the buttons start disabled. */
const noSubscribe = () => () => {};
function useRewardedAdReady() {
  return useSyncExternalStore(noSubscribe, () => Boolean(rewardedAdUnit()), () => false);
}

/** 덕질 wallet swap cards (대표 11/13 09:39 + 사용자 13:2x 환전기 벤치마크): each section is headed by ONE converter —
 *  two stacked cells, what I give on top (asset, name, 보유 N, 사용 cost) and what I get below (asset, name,
 *  보유 N, 획득 1), a joint chip on the seam, then one wide button. ≥1024 lays the same cells side by side with the button at the end.
 *  `part` renders one card (tickets heads 럭키드로우, hearts heads 덕질 미션); without it both stack (fixtures). The button runs behind the
 *  rewarded ad (video icon in every state), is primary only when it can be pressed, and reads 준비 중 without an ad unit. A guest sees
 *  the same cells with locked values and the sign-in action in the button's place. */
export function StanWallet({ locale, state, stamps, links, className, favoritePicker, part, loginHref }: { locale: AppLocale; state: WalletCardState; stamps: StanSlot; hearts: StanSlot; links: { hearts: string; claim?: string }; className?: string; favoritePicker?: ReactNode; part?: "tickets" | "hearts"; /** Signed out: the buttons and the received cell lead here (the login) instead of showing `state.action`. */ loginHref?: string }) {
  const w = walletCopy(locale), s = (key: Parameters<typeof dukjilText>[1], values?: unknown[]) => dukjilText(locale, key, values);
  const [open, setOpen] = useState(false), titleId = useId(), wide = useFanWide(), Overlay = wide ? Dialog : BottomSheet;
  const pendingRequest = usePendingExchange();
  const adReady = useRewardedAdReady();
  const pointCost = state.kind === "ready" ? state.pointCost : GROUP_WALLET_POINT_COST;
  const points: StanSlot = state.kind === "ready" ? state.points : state.kind === "guest" ? "locked" : state.kind === "loading" ? "loading" : "missing";
  const tickets = state.kind === "ready" ? state.tickets : points;
  const ready = state.kind === "ready", affordable = ready && state.points >= pointCost;
  const n = (value: number) => value.toLocaleString(locale);
  const ko = locale === "ko";
  const lock = <FanLockedValue locale={locale} size="title" />;
  /** 보유 N: the real balance (137P stays 137P past the cost) or the loading mark in the same line. A balance that failed to load leaves the line empty (the section's own error and retry say so) — no dash. A locked cell has no balance line: its lock sits on the name line. */
  const held = (slot: StanSlot, text: string) => typeof slot === "number" ? s("stanHeld", [text]) : slot === "loading" ? <FanSkeleton width={64} height={16} /> : null;
  /** 대표 11/29 195363: beside the coin only the number shows (보유 1,243); the screen reader still hears the unit. */
  const heldMileage = (slot: StanSlot) => typeof slot !== "number" ? held(slot, "") : <><span aria-hidden="true">{held(slot, slot.toLocaleString(locale, { useGrouping: "always" }))}</span><span className={styles.srOnly}>{held(slot, formatMileage(slot, locale))}</span></>;
  /** The amount carries a word, not a sign (대표 11/13 20:36: −100P read as a loss): 마일리지 100 사용 → 응모권 1장 획득. The word ends the line
   *  (대표 11/29 195363), with the lock right after it when signed out. Mileage has the coin and its name already, so its unit is only read out. */
  const amount = (side: "spend" | "gain", value: number, unit: string | undefined, slot: StanSlot) => <>
    <span className={styles.amount}>
      <FanNumber size="lg" value={value} unit={unit || undefined} locale={locale} />
      {side === "spend" ? <span className={styles.srOnly}>{formatMileage(value, locale, "auto", "unit")}</span> : null}
    </span>
    <span className={styles.tail}>
      <FanText role="meta" className={styles.amountLabel}>{s(side === "spend" ? "stanSpend" : "stanGain")}</FanText>
      {slot === "locked" ? lock : null}
    </span>
  </>;
  type Side = { cell: string; kind: keyof typeof WALLET_ASSETS; name: string; slot: StanSlot; held: ReactNode; amount: ReactNode; flash: [boolean, (event: AnimationEvent) => void] };
  /** Main line: name + amount + 사용/획득. Under it, smaller, the balance — what I have never competes with what moves.
   * Signed out (대표 11/28 195099) there is no second line: a small lock follows 사용/획득, so the lock adds no height. */
  const body = (side: Side) => <>
    <RewardIcon kind={side.kind === "coin" ? "point" : side.kind} size={40} className={styles.cellAsset} />
    <span className={styles.cellText}><span className={styles.cellMain}><FanText role="item" className={styles.cellName}>{side.name}</FanText>{side.amount}</span>{side.slot === "locked" ? null : <FanText role="meta" className={styles.cellHeld}><span className={styles.heldText}>{side.held}</span></FanText>}</span>
  </>;
  /** One button per card, as wide as the cells. Both run behind the rewarded ad (the video icon says so); with no ad unit it is the gray 준비 중. */
  const action = (name: string, enabled: boolean, extra: { onClick: () => void } | { href: string } | null) => state.kind === "guest" ? (loginHref ? <FanAction variant="primary" className={styles.reward} href={loginHref} leadingIcon={<FanIcon icon={SquarePlay} size={20} />}>{name}</FanAction> : state.action) : <FanAction variant={enabled ? "primary" : "neutral"} className={styles.reward} {...(enabled && extra ? extra : { disabled: true })} leadingIcon={<FanIcon icon={SquarePlay} size={20} />}>{adReady || enabled ? name : s("stanPreparing")}</FanAction>;
  const swap = (column: "tickets" | "hearts", from: Side, to: Side, href: string, button: ReactNode) => <div className={styles.swap} data-column={column}>
    <div className={styles.cells}>
      <div className={styles.cell} data-cell={from.cell} data-side="from" data-locked={from.slot === "locked" || undefined} data-changed={from.flash[0] || undefined} onAnimationEnd={from.flash[1]}>{body(from)}</div>
      <span className={styles.joint} aria-hidden="true"><FanIcon icon={ArrowDown} size={16} /></span>
      <Link className={styles.cell} data-cell={to.cell} data-side="to" data-locked={to.slot === "locked" || undefined} data-changed={to.flash[0] || undefined} onAnimationEnd={to.flash[1]} href={(state.kind === "guest" && loginHref ? loginHref : href) as Route}>{body(to)}</Link>
    </div>
    {button}
  </div>;
  const flashes = { points: useBalanceFlash(points), tickets: useBalanceFlash(tickets) };
  const show = (name: "tickets" | "hearts") => !part || part === name;
  return <section className={[styles.wallet, className].filter(Boolean).join(" ")} id={part ? `wallet-${part}` : "wallet"} aria-label={part === "tickets" ? `${w.points} → ${w.tickets}` : part === "hearts" ? s("stanFlowStamps") : s("stanWalletFlows")} data-wallet-card="stan" data-wallet-part={part}>
    {show("tickets") ? swap("tickets",
      { cell: "points", flash: flashes.points, kind: "coin", name: w.points, slot: points, held: heldMileage(points), amount: amount("spend", pointCost, undefined, points) },
      { cell: "tickets", flash: flashes.tickets, kind: "ticket", name: w.tickets, slot: tickets, held: held(tickets, typeof tickets === "number" ? `${n(tickets)}${ko ? "장" : ""}` : ""), amount: amount("gain", 1, ko ? "장" : "", tickets) },
      `/my/raffles?locale=${locale}`,
      action(rewardedExchangeCopy(locale).adExchange, ready && (Boolean(pendingRequest.pending) || (affordable && adReady)), { onClick: () => setOpen(true) })) : null}
    {show("hearts") ? favoritePicker ? <div className={`${styles.swap} ${styles.favoritePicker}`} data-cell="favorite-picker">{favoritePicker}</div> : <Link className={styles.cell} href={(state.kind === "guest" && loginHref ? loginHref : links.hearts) as Route}>
      <RewardIcon kind="stamp" size={40} className={styles.cellAsset} />
      <span>{s("stanFlowStamps")} {stamps === "locked" ? lock : held(stamps, typeof stamps === "number" ? n(stamps) : "")}</span>
    </Link> : null}
    {state.kind === "failed" && state.retry ? <FanAction onClick={state.retry}>{w.retry}</FanAction> : null}
    <Overlay open={open && ready} onClose={() => setOpen(false)} labelledBy={titleId} backdropClassName={styles.backdrop} contentClassName={styles.sheet}>
      {!wide && <span className={styles.handle} aria-hidden="true" />}
      <div className={styles.sheetTitle}><FanHeading id={titleId}>{rewardedExchangeCopy(locale).action}</FanHeading></div><div className={styles.sheetBalance}><div className={styles.sheetLabel}>{w.points}</div><div className={styles.sheetValue}><Value locale={locale} slot={points} unit={typeof points === "number" ? formatMileage(points, locale, "auto", "unit") : undefined} /></div></div>
      {ready && <StanExchange locale={locale} points={state.points} pointCost={pointCost} pendingRequest={pendingRequest} onSuccess={() => setOpen(false)} />}
    </Overlay>
  </section>;
}
