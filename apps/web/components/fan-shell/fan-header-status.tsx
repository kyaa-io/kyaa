"use client";

import { formatMileage } from "@/i18n/format-mileage";
import { useEffect, useRef } from "react";
import Link from "../fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { usePathname, useSearchParams } from "next/navigation";
import { RewardIcon } from "@/components/fan-ui/reward-icon";
import { RollingNumber, useChangeFlash } from "@/components/fan-ui/rolling-number";
import { fanLoginHref } from "@/components/login-href";
import { GROUP_WALLET_CHANGED_EVENT, useGroupRequest, useGroupResource } from "@/features/groups/ui/use-group-resource";
import { walletCopy } from "@/features/group-wallet/ui/copy";
import { defaultPassport } from "@/features/selected-bias/domain/selected-bias-pick";
import { useSelectedBias, type SelectedBias } from "@/features/selected-bias/ui/use-selected-bias";
import { fanStageLabel, fanTierName } from "@/features/rewards/domain/fan-stage";
import { FanTierBadge } from "@/features/rewards/ui/fan-tier-badge";
import { walletSchema } from "@/server/group-wallet/domain";
import type { AppLocale } from "@/i18n/locales";
import { headerStatusCopy } from "./fan-header-status-copy";
import styles from "./fan-header-status.module.css";

const parseWallet = (value: unknown) => walletSchema.parse(value);
const compactNumber = (value: number, locale: AppLocale) => new Intl.NumberFormat(locale, value >= 10_000 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(value);

/** The named favorite's passport; with none named, the highest-stage passport (대표 11/23 191773: the grade must show at the top right).
 * The header names the tier and, when the stage is known, its Roman numeral (실버 Ⅰ; 대표 11/30 문서 "상단 우측, 랭킹, 게시판, 대화방 모두", 11/26 193853 의 "이름만"을 바꿈). */
export function headerTier(bias: SelectedBias) {
  return bias.status === "ready" ? bias.selected ?? defaultPassport(bias.options) : null;
}

/** One header control; account changes remount it so the chip cannot follow another owner. */
export function FanHeaderStatus({ locale }: { locale: AppLocale }) {
  const auth = useGroupRequest();
  return <OwnedHeaderStatus key={auth.ownerKey} locale={locale} />;
}

function OwnedHeaderStatus({ locale }: { locale: AppLocale }) {
  const auth = useGroupRequest();
  const bias = useSelectedBias(locale);
  const wallet = useGroupResource(auth.authenticated ? "/api/me/wallet" : null, parseWallet);
  const retryWallet = wallet.retry;
  const retryBias = bias.retry;
  // A point change (earn, exchange) re-reads the wallet and the favorite so the chip rolls to the new value without a reload.
  useEffect(() => {
    const refresh = () => { retryWallet(); retryBias(); };
    window.addEventListener(GROUP_WALLET_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(GROUP_WALLET_CHANGED_EVENT, refresh);
  }, [retryWallet, retryBias]);
  const chip = useRef<HTMLSpanElement>(null);
  const pathname = usePathname() || "/";
  const query = useSearchParams()?.toString();
  const c = headerStatusCopy(locale);
  const w = walletCopy(locale);
  const loginHref = fanLoginHref(locale, `${pathname}${query ? `?${query}` : ""}`);
  const passport = headerTier(bias);
  const tier = passport?.tier;
  const myHref = `/my?locale=${locale}${passport ? `&passport=${encodeURIComponent(passport.slug)}#my-passport` : ""}`;
  const grade = tier ? (passport?.stage ? fanStageLabel(locale, passport.stage) : fanTierName(locale, tier)) : "";
  const points = wallet.data?.points;
  useChangeFlash(chip, [grade || undefined, points]);
  // A stale authenticated session must never keep a previously read member balance/tier on screen.
  const expired = wallet.failure?.status === 401 || wallet.failure?.status === 403;
  // Signed out (or a session that just ended) the header holds only the small 로그인 link — never the illustrated join chip (user 11/13).
  // Signed in without a favorite the capsule shows the points alone; joining a group is led by the home first-steps banner, not the header.
  if (!auth.authenticated || expired || bias.status === "guest") return <Link className={styles.trigger} href={loginHref}>{w.login}</Link>;
  const gradeName = [c.status, grade].join(" · ");
  const milesName = points === undefined ? w.points : formatMileage(points, locale);
  const format = (value: number) => compactNumber(value, locale);

  // 제보 196514: the grade opens MY (the favorite's passport), the mileage opens 굿즈 (/benefits) — two links a step apart.
  return <span ref={chip} className={styles.status} data-header-status="">
    {tier && <Link className={styles.trigger} href={myHref as Route} onNavigate={(event) => {
      const currentPage = new URL(window.location.href);
      if (!passport || currentPage.pathname !== "/my" || currentPage.hash !== "#my-passport"
        || currentPage.searchParams.get("passport") !== passport.slug) return;
      // Reopen the favorite even if the viewer selected another passport at this URL.
      event.preventDefault();
      window.dispatchEvent(new Event("hashchange"));
    }} aria-label={gradeName}><span className={styles.grade} data-header-tier={tier} title={grade}><FanTierBadge tier={tier} stageKey={passport?.stage?.key} locale={locale} size={16} eager /><span>{grade}</span></span></Link>}
    <Link className={styles.trigger} href={`/benefits?locale=${locale}` as Route} aria-label={milesName} data-header-miles=""><span className={styles.value}><RewardIcon kind="point" alt="" width={16} height={16} />{points === undefined ? null : <RollingNumber value={points} format={format} />}</span></Link>
  </span>;
}
