"use client";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanLockedValue } from "@/components/fan-ui/fan-locked-value";
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { RewardIcon } from "@/components/fan-ui/reward-icon";
import { walletCopy } from "@/features/group-wallet/ui/copy";
import type { WalletCardState } from "@/features/group-wallet/ui/wallet-card";
import { goodsMileageBalance } from "@/features/groups/goods-menu-copy";
import type { AppLocale } from "@/i18n/locales";
import { heldTicketsText, luckyEntryText } from "./lucky-guide-copy";
import styles from "./lucky-wallet.module.css";

/** 이미 갖고 있는 응모권(0장이면 줄이 없다). 누르면 응모 내역. */
export function HeldTickets({ locale, tickets }: { locale: AppLocale; tickets: number }) {
  if (tickets <= 0) return null;
  return <span className={styles.tickets} data-held-tickets=""><FanSectionLink href={`/my/raffles?locale=${locale}`}>{heldTicketsText(locale, tickets)}</FanSectionLink></span>;
}

/** 굿즈 메뉴가 꺼진 덕질 탭의 럭키드로우 지갑 칸: 팬페이지·덕질미션북과 같은 응모 문장(`luckyEntryText`)과 내 마일리지.
 *  응모권 교환은 없다(사용자 11/30 23:1x). 비로그인은 잠근 값과 로그인 하나다. */
export function LuckyWallet({ locale, state, loginHref }: { locale: AppLocale; state: WalletCardState; loginHref: string }) {
  const { title, entry, earn } = luckyEntryText(locale);
  return <FanSurface className={styles.card} id="wallet-tickets" aria-label={title} data-wallet-card="lucky"><div className={styles.layout}>
    <div className={styles.how}>
      <FanText as="p" role="item">{title}</FanText>
      <FanText as="p" role="body">{entry}</FanText>
      <FanText as="p" role="meta">{earn}</FanText>
    </div>
    <div className={styles.mine}>
      <div className={styles.balance} data-lucky-balance="">
        <RewardIcon kind="point" size={24} />
        {state.kind === "ready" ? <FanText role="item">{goodsMileageBalance(locale, state.points)}</FanText>
          : state.kind === "loading" ? <FanSkeleton width={136} height={24} />
          : <><FanText role="item">{walletCopy(locale).points}</FanText>{state.kind === "guest" ? <FanLockedValue locale={locale} size="title" /> : null}</>}
      </div>
      {state.kind === "ready" ? <HeldTickets locale={locale} tickets={state.tickets} /> : null}
      {state.kind === "guest" ? <FanAction variant="primary" fullWidth href={loginHref}>{walletCopy(locale).login}</FanAction> : null}
    </div>
  </div></FanSurface>;
}
