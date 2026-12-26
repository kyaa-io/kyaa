"use client";

import { FanText } from "@/components/fan-ui/fan-text";
import { FanAction } from "@/components/fan-ui/fan-action";
import { toContentLocale } from "@/i18n/locales";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanNumUnit } from "@/components/fan-ui/fan-num-unit";
import { TierHistoryList } from "@/features/tier-history/ui/tier-history-list";
import { tierHistoryCopy } from "@/features/tier-history/ui/tier-history-copy";
import type { AppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/features__passport__ui__passport-screens";
import { additionalLocales, translate, mongolianOrEnglish } from "@/i18n/messages";
import { usePageLocale } from "@/components/locale-provider";

import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { sanitizeFanPageReturnTo } from "@/features/quiz/domain/live-return-context";
import { fanPageReturnLabel } from "@/components/fan-ui/fanpage-return-copy";

import { CommunityStampCollection } from "@/features/community-stamps/ui/community-stamp-collection";
import { useCommunityStamps } from "@/features/community-stamps/ui/use-community-stamps";

import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, ChevronRight, CircleHelp, ExternalLink, Heart, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { CreatorImage } from "@/components/fan-ui/creator-image";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { fanLoginHref } from "@/components/login-href";
import { PassportBookBody, PassportBookCard, PassportDataLine, PassportSlotRow, PassportSwitcher, nextTierStep, usePassportBook } from "@/features/my/ui/my-passport-card";
import { useSelectedBias } from "@/features/selected-bias/ui/use-selected-bias";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { useRouter, useSearchParams } from "next/navigation";
import type { Route } from "next";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { BottomSheet, Drawer } from "@/components/ui/overlay/accessible-overlay";
import { parsePassportCollectionResponse } from "../domain/passport-collection";
import type { PassportDetail } from "../domain/passport-detail";
import { displayStampCount, passportStampDisplay } from "../domain/first-like-stamp";
import { levelLabel, stampTypeLabel, type PassportLocale } from "../domain/passport-read-model";
import type { StampDetail } from "../domain/stamp-detail";
import {
  StampArtwork,
  stampArtworkSrc,
  type PassportStampType,
} from "./passport-stamp-artwork";
import { PassportBook, shortFanId } from "./passport-book";
import { passportBookText } from "./passport-book-copy";
import { fanUtilityCanvasClassName } from "../../../components/fan-ui/fan-surface";
import { useOwnedFanResource } from "../../../components/fan-ui/use-owned-fan-resource";
import { Avatar, AvatarPlaceholder } from "../../profile/ui/avatar";
import { useAvatar } from "../../profile/ui/use-avatar";
import { fanStageLabel } from "../../rewards/domain/fan-stage";
import { FanStageTooltip } from "../../rewards/ui/fan-stage-tooltip";
import { FanTierJourney } from "../../rewards/ui/fan-tier-journey";
import { DukjilProvider, useDukjil } from "@/features/dukjil/ui/dukjil-provider";
import { dukjilText } from "@/features/dukjil/ui/dukjil-copy";
import { communityStampThumb } from "@/features/community-stamps/domain/community-stamps";
import { GuestMissionBook, PassportMissionBook, StackedStampPages } from "./passport-mission-book";
import Image from "next/image";
import { FanLockedValue } from "@/components/fan-ui/fan-locked-value";
import { GuestLoginAction } from "@/features/my/ui/guest-login";
import { PassportXShare } from "./passport-x-share";
import styles from "./passport-screens.module.css";


const copy = {
  ko: {
    passports: "내 패스포트", discover: "최애 찾기", open: "패스포트 보기",
    emptyTitle: "아직 발급된 패스포트가 없어요.", emptyAction: "팬 인증 가능한 크리에이터 보기",
    retry: "다시 불러오기", loadError: "기록을 불러오지 못했어요.", loadErrorBody: "잠시 후 다시 시도해 주세요. 이미 저장된 기록은 사라지지 않아요.", login: "로그인하고 내 기록 보기",
    issued: "발급", score: "팬 점수", stamps: "스탬프", digital: "기록 등록 상태", pending: "기록을 등록하고 있어요", complete: "기록 등록이 완료됐어요", needsHelp: "기록 등록 상태를 확인해 주세요",
    stampBook: "스탬프 모음", activity: "최근 활동", noActivity: "아직 활동 기록이 없어요.", 
    emptySlot: "다음 순간을 기다리는 중", earned: "받은 스탬프 보기",
    points: "점", digitalInfo: "기록 등록 정보", token: "기록 번호", transaction: "등록 기록", explorer: "등록 기록 보기", noFacts: "등록 확인 정보가 아직 없어요.",
    stampDetail: "스탬프 상세", earnedOn: "받은 날", activityDate: "활동한 날", reward: "팬 점수", backPassport: "패스포트로 돌아가기", notFound: "기록을 찾을 수 없어요.", notFoundBody: "삭제되었거나 내 소유의 기록이 아닐 수 있어요.",
    nextLevel: "다음 등급", levelMax: "최고 등급에 도달했어요.", remaining: "점 남음", nextBenefit: "다음 혜택", benefitReady: "지금 받을 수 있어요.", participationReady: "지금 참여할 수 있어요.", benefitLocked: "조건을 달성하면 받을 수 있어요.", viewBenefit: "혜택 확인하기", relatedActivity: "관련 활동", currentScore: "현재", requiredScore: "필요", opensAt: "공개",
    firstReaction: "첫 좋아요", firstReactionDate: "첫 좋아요를 남긴 날", firstReactionTransaction: "첫 좋아요 등록 기록",
  },
  get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
    passports: localizedMessages.me6897dd75bd1[translationLocale], discover: localizedMessages.mdef75c1884a4[translationLocale], open: localizedMessages.mfc76989a61b9[translationLocale],
    emptyTitle: localizedMessages.m1864d69ebd2a[translationLocale], emptyAction: localizedMessages.mbfa0d61142d3[translationLocale],
    retry: localizedMessages.mb4379c372d8c[translationLocale], loadError: localizedMessages.m3b80a3121288[translationLocale], loadErrorBody: localizedMessages.m2ab7fcbaaf3d[translationLocale], login: localizedMessages.mb23955ded091[translationLocale],
    issued: localizedMessages.me21434252594[translationLocale], score: localizedMessages.m0b081127588e[translationLocale], stamps: localizedMessages.mbc614a24872e[translationLocale], digital: localizedMessages.m340ae2353038[translationLocale], pending: localizedMessages.mf61f0a1c1ea3[translationLocale], complete: localizedMessages.m2abdc2da22b2[translationLocale], needsHelp: localizedMessages.m05766dc82114[translationLocale],
    stampBook: localizedMessages.mbd926ecb9a0a[translationLocale], activity: localizedMessages.mb26bfbbe9b01[translationLocale], noActivity: localizedMessages.m83d6d2b708c0[translationLocale], 
    emptySlot: localizedMessages.ma76da83341eb[translationLocale], earned: localizedMessages.mcf03511bc0de[translationLocale],
    points: localizedMessages.m5058ce8d84cf[translationLocale], digitalInfo: localizedMessages.m5a8d2ab5532f[translationLocale], token: localizedMessages.mc4766245431c[translationLocale], transaction: localizedMessages.m6fd0f304e6fe[translationLocale], explorer: localizedMessages.mbb1fcacb0088[translationLocale], noFacts: localizedMessages.mc22636f8e2b3[translationLocale],
    stampDetail: localizedMessages.m0f3be195bc4a[translationLocale], earnedOn: localizedMessages.me0161251536f[translationLocale], activityDate: localizedMessages.m7a385bc95031[translationLocale], reward: localizedMessages.m06dafc751133[translationLocale], backPassport: localizedMessages.md0e4ec808f3a[translationLocale], notFound: localizedMessages.m35f21c723389[translationLocale], notFoundBody: localizedMessages.m3151e4f3276f[translationLocale],
    nextLevel: localizedMessages.m0d0fe339dc82[translationLocale], levelMax: localizedMessages.m91ac4dc48d6e[translationLocale], remaining: localizedMessages.m1703d305925e[translationLocale], nextBenefit: localizedMessages.m0394ccf9fa80[translationLocale], benefitReady: localizedMessages.me6266f60b794[translationLocale], participationReady: localizedMessages.m13d5416c4e58[translationLocale], benefitLocked: localizedMessages.m417a03223434[translationLocale], viewBenefit: localizedMessages.m3b1b0ad50a6b[translationLocale], relatedActivity: localizedMessages.ma154c43cdd92[translationLocale], currentScore: localizedMessages.m5e68cf5fdfe8[translationLocale], requiredScore: localizedMessages.mc5ca7741f741[translationLocale], opensAt: localizedMessages.m49be08ad96ce[translationLocale],
    firstReaction: localizedMessages.m8c011de843b8[translationLocale], firstReactionDate: localizedMessages.m20bcb4f2133a[translationLocale], firstReactionTransaction: localizedMessages.m65be95e9b73c[translationLocale],
  })); },
  en: {
    passports: "My Passports", discover: "Discover artists", open: "Open Passport",
    emptyTitle: "No Passports yet", emptyAction: "Find artists to verify",
    retry: "Try again", loadError: "We couldn’t load your records.", loadErrorBody: "Please try again shortly. Your saved records are safe.", login: "Log in to view my records",
    issued: "Issued", score: "Fan Score", stamps: "Stamps", digital: "Record registration status", pending: "Registering your record", complete: "Record registration is complete", needsHelp: "Check the record registration status",
    stampBook: "Stamp Book", activity: "Recent activity", noActivity: "No activity yet", 
    emptySlot: "Waiting for your next moment", earned: "View earned Stamp",
    points: "pts", digitalInfo: "Record registration details", token: "Record ID", transaction: "Registration record", explorer: "View registration record", noFacts: "Registration details aren’t available yet.",
    stampDetail: "Stamp details", earnedOn: "Issued", activityDate: "Activity date", reward: "Fan Score", backPassport: "Back to Passport", notFound: "Record not found", notFoundBody: "It may not exist or may not belong to your account.",
    nextLevel: "Next Level", levelMax: "You reached the highest Level.", remaining: "pts remaining", nextBenefit: "Next benefit", benefitReady: "Available now", participationReady: "You can participate now.", benefitLocked: "Complete the conditions to unlock it.", viewBenefit: "View benefit", relatedActivity: "Related activity", currentScore: "Current", requiredScore: "Required", opensAt: "Opens",
    firstReaction: "First Like", firstReactionDate: "First like recorded", firstReactionTransaction: "First Like registration record",
  },

  ...additionalLocales((translationLocale) => ({
    passports: localizedMessages.me6897dd75bd1[translationLocale], discover: localizedMessages.mdef75c1884a4[translationLocale], open: localizedMessages.mfc76989a61b9[translationLocale],
    emptyTitle: localizedMessages.m1864d69ebd2a[translationLocale], emptyAction: localizedMessages.mbfa0d61142d3[translationLocale],
    retry: localizedMessages.mb4379c372d8c[translationLocale], loadError: localizedMessages.m3b80a3121288[translationLocale], loadErrorBody: localizedMessages.m2ab7fcbaaf3d[translationLocale], login: localizedMessages.mb23955ded091[translationLocale],
    issued: localizedMessages.me21434252594[translationLocale], score: localizedMessages.m0b081127588e[translationLocale], stamps: localizedMessages.mbc614a24872e[translationLocale], digital: localizedMessages.m340ae2353038[translationLocale], pending: localizedMessages.mf61f0a1c1ea3[translationLocale], complete: localizedMessages.m2abdc2da22b2[translationLocale], needsHelp: localizedMessages.m05766dc82114[translationLocale],
    stampBook: localizedMessages.mbd926ecb9a0a[translationLocale], activity: localizedMessages.mb26bfbbe9b01[translationLocale], noActivity: localizedMessages.m83d6d2b708c0[translationLocale], 
    emptySlot: localizedMessages.ma76da83341eb[translationLocale], earned: localizedMessages.mcf03511bc0de[translationLocale],
    points: localizedMessages.m5058ce8d84cf[translationLocale], digitalInfo: localizedMessages.m5a8d2ab5532f[translationLocale], token: localizedMessages.mc4766245431c[translationLocale], transaction: localizedMessages.m6fd0f304e6fe[translationLocale], explorer: localizedMessages.mbb1fcacb0088[translationLocale], noFacts: localizedMessages.mc22636f8e2b3[translationLocale],
    stampDetail: localizedMessages.m0f3be195bc4a[translationLocale], earnedOn: localizedMessages.me0161251536f[translationLocale], activityDate: localizedMessages.m7a385bc95031[translationLocale], reward: localizedMessages.m06dafc751133[translationLocale], backPassport: localizedMessages.md0e4ec808f3a[translationLocale], notFound: localizedMessages.m35f21c723389[translationLocale], notFoundBody: localizedMessages.m3151e4f3276f[translationLocale],
    nextLevel: localizedMessages.m0d0fe339dc82[translationLocale], levelMax: localizedMessages.m91ac4dc48d6e[translationLocale], remaining: localizedMessages.m1703d305925e[translationLocale], nextBenefit: localizedMessages.m0394ccf9fa80[translationLocale], benefitReady: localizedMessages.me6266f60b794[translationLocale], participationReady: localizedMessages.m13d5416c4e58[translationLocale], benefitLocked: localizedMessages.m417a03223434[translationLocale], viewBenefit: localizedMessages.m3b1b0ad50a6b[translationLocale], relatedActivity: localizedMessages.ma154c43cdd92[translationLocale], currentScore: localizedMessages.m5e68cf5fdfe8[translationLocale], requiredScore: localizedMessages.mc5ca7741f741[translationLocale], opensAt: localizedMessages.m49be08ad96ce[translationLocale],
    firstReaction: localizedMessages.m8c011de843b8[translationLocale], firstReactionDate: localizedMessages.m20bcb4f2133a[translationLocale], firstReactionTransaction: localizedMessages.m65be95e9b73c[translationLocale],
  }))
} as const;

function withLocale(path: string, locale: AppLocale): Route { return `${path}?locale=${locale}` as Route; }
function date(value: string, locale: AppLocale): string { return new Intl.DateTimeFormat(locale, { calendar: "gregory", year: "numeric", month: "short", day: "numeric" }).format(new Date(value)); }
function passportDate(value: string, locale: AppLocale): string { return new Intl.DateTimeFormat(locale, { calendar: "gregory", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value)); }
function maskHash(value: string): string { return `${value.slice(0, 8)}…${value.slice(-6)}`; }

function issuanceText(status: string, txHash: string | null | undefined, locale: AppLocale) {
  const c = copy[locale];
  if (status === "minted") return txHash ? c.complete : c.needsHelp;
  if (status === "permanent_failure") return c.needsHelp;
  return c.pending;
}

function missingConditionText(
  condition: NonNullable<PassportDetail["nextBenefit"]>["missingConditions"][number],
  locale: AppLocale,
): string {
  const c = copy[locale];
  switch (condition.type) {
    case "score":
      return `${c.score}: ${c.currentScore} ${condition.current} / ${c.requiredScore} ${condition.required}`;
    case "level":
      return `${c.nextLevel}: ${levelLabel(locale, condition.required)}`;
    case "stamp":
      return `Stamp: ${stampTypeLabel(locale, condition.required)}`;
    case "activity":
      return locale === "ko" ? `활동: ${stampTypeLabel(locale, condition.required)}` : translate(locale, localizedMessages.m9b94aca36d75, "Activity: {0}", [stampTypeLabel(locale, condition.required)]);
    case "opens_at":
      return `${c.opensAt}: ${date(condition.at, locale)}`;
  }
}

function safeExplorerUrl(baseUrl: string, txHash: string): string | null {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) return null;
  try {
    const base = new URL(baseUrl);
    if (
      base.protocol !== "https:" ||
      base.pathname !== "/" ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    ) return null;
    const target = new URL(`/tx/${txHash}`, base);
    return target.origin === base.origin && target.pathname === `/tx/${txHash}` ? target.href : null;
  } catch { return null; }
}

function Frame({ locale, children, presentation = "page", collection = false }: { locale: AppLocale; children: React.ReactNode; presentation?: "page" | "overlay"; collection?: boolean }) {
  if (presentation === "overlay") return <div className={`${styles.app} ${styles.overlayApp}`} data-fan-surface lang={locale}><main className={styles.overlayMain}>{children}</main></div>;
  return <FanAppFrame locale={locale} className={collection ? fanUtilityCanvasClassName : undefined} mainId="passport-content"><div className={`${styles.app} ${collection ? styles.collectionApp : ""}`}><FanContentContainer as="main" className={styles.main} id="passport-content" tabIndex={-1}>{children}</FanContentContainer></div></FanAppFrame>;
}

function Skeleton({ detail = false, locale }: { detail?: boolean; locale: AppLocale }) { return <div className={styles.skeleton} role="status" aria-label={locale === "ko" ? "패스포트 불러오는 중" : translate(locale, localizedMessages.mc27600a8c8ca, "Loading Passport")} aria-busy="true"><div className={styles.skeletonLine} /><div className={styles.skeletonLineShort} /><div className={detail ? styles.skeletonDetail : styles.skeletonGrid}>{Array.from({ length: detail ? 5 : 3 }, (_, i) => <span key={i} />)}</div></div>; }

/** 비로그인 패스포트. 카드 외곽과 표지는 그대로 두고 내 값(팬 점수·스탬프)은 잠근 칸으로 둔다. 목록은 카드만, 상세는 제목과 공개 미션북 9칸을 더한다. */
function PassportGuest({ locale, returnTo, detail }: { locale: AppLocale; returnTo: string; detail: boolean }) {
  const c = copy[locale];
  return <>
    {detail ? <><PageHeading title={c.passports} /><nav className={styles.switcher} aria-label={passportBookText(locale, "switcherLabel")}><ul>
      <li><span className={styles.switcherItem} data-current="true"><span className={styles.switcherFace}><Heart aria-hidden="true" /></span></span></li>
      <li><Link className={styles.switcherItem} href={fanLoginHref(locale, returnTo) as Route} aria-label={c.login}><span className={styles.switcherAdd}><Plus aria-hidden="true" /></span></Link></li>
    </ul></nav></> : null}
    <div className={detail ? styles.guestDetail : undefined}>
    <section className={styles.collection} aria-label={c.passports}>
      <article className={`${styles.passportCard} ${styles.guestCard}`} aria-label={c.passports}>
        <div className={styles.collectionCardLabel}><span>FAN PASSPORT</span><span aria-hidden="true">kyaa.</span></div>
        <div className={styles.collectionCardMain}>
          <div className={`${styles.cardMedia} ${styles.guestCover}`}><Image src="/images/passport/passport-open-book.svg" alt="" width={1536} height={1024} unoptimized /></div>
          <div className={styles.collectionCardBody}>
            <div className={styles.cardFacts}>
              <span><strong><FanLockedValue locale={locale} /></strong><small>{c.score}</small></span>
              <span><strong><FanLockedValue locale={locale} /></strong><small>{c.stamps}</small></span>
            </div>
          </div>
        </div>
        <div className={styles.guestAction}><GuestLoginAction locale={locale} returnTo={returnTo} variant="primary" fullWidth /></div>
      </article>
    </section>
    {detail ? <DukjilProvider locale={locale}><GuestMissionBook locale={locale} /></DukjilProvider> : null}
    </div>
  </>;
}

function StateMessage({ locale, kind, retry, returnTo, detail = true }: { locale: AppLocale; kind: "auth" | "missing" | "network"; retry: () => void; returnTo: string; detail?: boolean }) {
  const c = copy[locale]; const missing = kind === "missing";
  if (kind === "auth") return <PassportGuest locale={locale} returnTo={returnTo} detail={detail} />;
  return <section className={styles.state} aria-labelledby="state-title" role={kind === "network" ? "alert" : "status"}><CircleHelp aria-hidden="true" /><h1 id="state-title">{missing ? c.notFound : c.loadError}</h1><p>{missing ? c.notFoundBody : c.loadErrorBody}</p>{kind === "network" ? <button className={styles.primaryButton} type="button" onClick={retry}><RotateCcw aria-hidden="true" />{c.retry}</button> : <Link className={styles.secondaryButton} href={withLocale("/passports", locale)}>{c.backPassport}</Link>}</section>;
}

function PageHeading({ title, back, action }: { title: string; back?: React.ReactNode; action?: React.ReactNode }) { return <div className={styles.heading}>{back}<div className={action ? styles.headingRow : undefined}><FanHeading as="h1">{title}</FanHeading>{action}</div></div>; }

function DigitalStatus({ status, txHash, locale }: { status: string; txHash: string | null | undefined; locale: AppLocale }) { const complete = status === "minted" && !!txHash; return <span className={styles.digitalStatus} data-complete={complete}><span aria-hidden="true">{complete ? <Check /> : <Sparkles />}</span>{issuanceText(status, txHash, locale)}</span>; }

const parseCollection = (body: unknown) => parsePassportCollectionResponse(body).passports;
const parsePassport = (body: unknown) => (body as { passport: PassportDetail }).passport;
const parseStamp = (body: unknown) => (body as { stamp: StampDetail }).stamp;
const mintNeedsRefresh = (status: string | undefined) => status === "queued" || status === "processing" || status === "retryable";
const collectionNeedsRefresh = (passports: ReturnType<typeof parseCollection>) => passports.some(p => mintNeedsRefresh(p.mint.status));
const passportNeedsRefresh = (passport: PassportDetail) => mintNeedsRefresh(passport.mint.status)
  || mintNeedsRefresh(passport.firstReaction?.mintStatus) || passport.stamps.some(s => mintNeedsRefresh(s.mint.status));
const stampNeedsRefresh = (stamp: StampDetail) => mintNeedsRefresh(stamp.mint.status);

// One owner for the stamp total shown on both the list card and the detail hero: passport stamps plus this creator's community stamps.
const creatorCommunityStampCount = (state: ReturnType<typeof useCommunityStamps>["state"], slug: string) => state.status === "ready" ? state.data.stamps.filter(stamp => stamp.celebritySlug === slug).length : 0;

function RefreshNotice({ failed, retry, locale }: { failed: boolean; retry: () => void; locale: AppLocale }) {
  return failed ? <p className={styles.refreshNotice} role="status">{copy[locale].loadError} <button className={styles.secondaryButton} type="button" onClick={retry}>{copy[locale].retry}</button></p> : null;
}


const issuedLabels = {
  ko: "전체 팬 패스포트 누적 발급 {n}건", en: "Fan passports issued across kyaa: {n}",
  ja: "ファンパスポート累計発行数 {n}件", "zh-Hans": "粉丝护照累计签发 {n} 本",
  "zh-Hant": "粉絲護照累計核發 {n} 本", es: "Pasaportes de fans emitidos en total: {n}",
  id: "Total paspor penggemar yang diterbitkan: {n}", vi: "Tổng số hộ chiếu người hâm mộ đã cấp: {n}",
  th: "หนังสือเดินทางแฟนคลับที่ออกทั้งหมด {n} เล่ม", pt: "Total de passaportes de fãs emitidos: {n}",
  fr: "Total des passeports de fans délivrés : {n}", ru: "Всего выдано паспортов фанатов: {n}",
  mn: "Нийт олгосон фэний паспорт: {n}",
};

export function PassportCollectionScreen({ issuedCount }: { issuedCount?: number | null } = {}) {
  const locale = usePageLocale(); const c = copy[locale]; const auth = usePrivy();
  const fetcher = useOwnedFanResource(`/api/passports?locale=${toContentLocale(locale)}&tierStages=1&firstLikeStamp=1`, parseCollection, auth, collectionNeedsRefresh);
  const communityStamps = useCommunityStamps();
  return <Frame locale={locale} collection><div className={styles.collectionHeading}>
      <PageHeading title={c.passports} />
      {issuedCount != null && <FanText role="meta" className={styles.issuedCount}>{issuedLabels[locale].replace("{n}", issuedCount.toLocaleString(locale))}</FanText>}
      {(fetcher.state.status === "ready" && fetcher.state.data.length > 0) || (fetcher.state.status === "error" && fetcher.state.kind === "auth") ? <Link className={styles.discoverLink} href={withLocale("/celebrities", locale)}>{c.discover}<ArrowRight aria-hidden="true" /></Link> : null}
    </div>
    <div id="collection" className={styles.collectionAnchor}>{fetcher.state.status === "loading" ? <Skeleton locale={locale} /> : fetcher.state.status === "error" ? <StateMessage locale={locale} kind={fetcher.state.kind} retry={fetcher.retry} returnTo={`/passports?locale=${locale}`} detail={false} /> : fetcher.state.data.length === 0 ? <section className={styles.empty} role="status"><BookOpen aria-hidden="true" /><h2>{c.emptyTitle}</h2><Link className={styles.primaryButton} href={withLocale("/celebrities", locale)}>{c.emptyAction}<ArrowRight aria-hidden="true" /></Link></section> : <>
      <DukjilProvider locale={locale}><section className={styles.collection} data-single={fetcher.state.data.length === 1 || undefined} aria-label={locale === "ko" ? "패스포트 목록" : translate(locale, localizedMessages.mbba0de6c334a, "Passport collection")}>{fetcher.state.data.map((passport) => <PassportCollectionCard key={passport.id} passport={passport} locale={locale} single={fetcher.state.status === "ready" && fetcher.state.data.length === 1} communityCount={creatorCommunityStampCount(communityStamps.state, passport.celebrity.slug)} />)}</section></DukjilProvider></>}</div>
  </Frame>;
}

/** 스탬프 수. 정책이 켜져 있으면 지금 채우는 미션북 쪽의 찍힌 칸/그 쪽의 칸(MY·상세와 같은 값)이고, 꺼져 있으면 받은 스탬프 수다. */
function PassportStampFact({ book, fallback, locale, href }: { book: ReturnType<typeof usePassportBook>; fallback: number; locale: AppLocale; href: Route }) {
  const c = copy[locale];
  const value = book.status === "loading" ? <FanSkeleton width={48} height={24} /> : book.page ? <FanNumber value={book.page.filled} unit={`/${book.page.slots.length}`} size="lg" locale={locale} /> : <FanNumber value={fallback} size="lg" locale={locale} />;
  return <Link href={href}><strong data-passport-stamp-count>{value}</strong><small>{c.stamps}</small></Link>;
}

function PassportCollectionCard({ passport, locale, single, communityCount }: { passport: ReturnType<typeof parseCollection>[number]; locale: AppLocale; single: boolean; communityCount: number }) {
  const c = copy[locale];
  const book = usePassportBook(passport.id);
  return <article className={styles.passportCard}>
    <div className={styles.collectionCardLabel}><span>FAN PASSPORT</span><span aria-hidden="true">kyaa.</span></div>
    <div className={styles.collectionCardMain}>
      <Link className={styles.cardMainLink} href={withLocale(`/passports/${passport.id}`, locale)} aria-label={`${passport.celebrity.name} · ${c.open}`}>
        <div className={styles.cardMedia}><CreatorImage locale={locale} slug={passport.celebrity.slug} src={passport.celebrity.image.url} alt={passport.celebrity.image.alt} fill sizes="92px" presentation="passportCard" position={passport.celebrity.image.position} photos={passport.celebrity.photos} /></div>
      </Link>
      <div className={styles.collectionCardBody}>
        <div className={styles.cardTop}>
          <h2>{passport.celebrity.name}</h2>
          <FanStageTooltip variant="compact" celebrityName={passport.celebrity.name} tier={passport.score.level} points={passport.score.points} stageProgress={passport.score.stageProgress} locale={locale} />
        </div>
        <div className={styles.cardFacts}>
          <PassportStampFact book={book} fallback={displayStampCount(passport.stampSummary.total, passport.firstReactionRecorded) + communityCount} locale={locale} href={`/passports/${passport.id}?locale=${locale}#mission-book` as Route} />
        </div>
      </div>
      {single && book.page ? <div className={styles.singleSlots}><PassportSlotRow page={book.page} locale={locale} /></div> : null}
    </div>
    {passport.mint.status === "permanent_failure" || passport.mint.status === "retryable" || (passport.mint.status === "minted" && !passport.mint.txHash) ? <div className={styles.collectionIssuance}><DigitalStatus status={passport.mint.status} txHash={passport.mint.txHash} locale={locale} /></div> : null}
    <Link className={styles.openLabel} href={withLocale(`/passports/${passport.id}`, locale)}><BookOpen aria-hidden="true" /><span>{c.open}</span><ArrowRight aria-hidden="true" /></Link>
  </article>;
}

/** 상세 맨 위: MY 패스포트 카드와 같은 여권 그림·등급·스탬프 진행·9칸, 그리고 여권 정보 줄. 패스포트가 둘 이상이면 MY와 같은 이전·다음·최애 메뉴로 다른 패스포트 상세를 연다. */
function PassportDetailCard({ passport, locale, fanName, fallbackCount, starLabel, children }: { passport: PassportDetail; locale: AppLocale; fanName: string; fallbackCount: number; starLabel: string; children: React.ReactNode }) {
  const c = copy[locale];
  const router = useRouter();
  const bias = useSelectedBias(locale);
  const book = usePassportBook(passport.id);
  const stage = passport.score.stageProgress ?? null;
  const continuousTierPercent = stage?.next && stage.unit === "stamps"
    && Math.max(stage.remaining, stage.next.minimumScore - stage.current.minimumScore) > 10
    ? stage.progressPercent
    : undefined;
  const celebrity = { slug: passport.celebrity.slug, name: passport.celebrity.name, image: passport.celebrity.image.url, imagePosition: passport.celebrity.image.position, photos: passport.celebrity.photos };
  const options = bias.options;
  const index = options.findIndex(option => option.passportId === passport.id);
  const open = (slug: string) => {
    const target = options.find(option => option.slug === slug);
    if (!target || target.passportId === passport.id) return;
    bias.select(slug);
    router.push(`/passports/${encodeURIComponent(target.passportId)}?locale=${locale}`, { scroll: false });
  };
  return <PassportBookCard label={`${passport.celebrity.name} Fan Passport`}>
    <PassportBookBody passportId={passport.id} celebrity={celebrity} tier={passport.score.level} stageKey={stage?.current.key ?? null}
      tierName={stage ? fanStageLabel(locale, stage.current) : passport.display.level} tierStep={nextTierStep(locale, { stageProgress: stage })} book={book}
      href={creatorHomeHref(passport.celebrity.slug) + `?locale=${locale}`} bookLabel={starLabel} locale={locale} fallbackCount={fallbackCount} slots={false} compactProgress continuousTierPercent={continuousTierPercent} after={children}
      switcher={options.length > 1 && index >= 0 ? (art) => <PassportSwitcher creators={[...options]} index={index} labels={{ title: c.passports, creators: passportBookText(locale, "switcherLabel") }} onSelect={open}>{art}</PassportSwitcher> : undefined}
      error={book.status === "error" ? { message: c.loadError, retryLabel: c.retry, onRetry: book.retry } : null}
      details={<PassportDataLine items={[
        { label: "FAN NAME", value: fanName },
        { label: "DATE OF ISSUE", value: passportDate(passport.issuedAt, locale), tabular: true },
        { label: "FAN ID", value: shortFanId(passport.id), tabular: true },
      ]} />} />
  </PassportBookCard>;
}

/** 상세 숫자 칸의 스탬프 수. 미션북 정책이 켜져 있으면 위 여권 카드의 '이번 쪽' 칸이 같은 값을 보여 주므로 그리지 않고, 꺼져 있을 때만 받은 스탬프 수를 둔다. */
function HeroStampFact({ passportId, fallback, locale }: { passportId: string; fallback: number; locale: AppLocale }) {
  const book = usePassportBook(passportId);
  if (book.status !== "off") return null;
  return <PassportStampFact book={book} fallback={fallback} locale={locale} href={"#mission-book" as Route} />;
}

function DigitalDisclosure({ mint, locale, explorerBaseUrl }: { mint: { status: string; txHash: string | null; tokenId: string | null }; locale: AppLocale; explorerBaseUrl: string }) {
  const c = copy[locale]; const explorer = mint.status === "minted" && mint.txHash ? safeExplorerUrl(explorerBaseUrl, mint.txHash) : null;
  const transaction = mint.txHash ? maskHash(mint.txHash) : null;
  const explorerLabel = mint.txHash
    ? locale === "ko" ? `등록 기록 ${mint.txHash}, 등록 기록을 새 탭에서 열기` : translate(locale, localizedMessages.m2777a4cfeb09, "Registration record {0}, open registration record in a new tab", [mint.txHash])
    : "";
  return <details className={styles.disclosure}><summary>{c.digitalInfo}</summary><div>{mint.tokenId ? <p><span>{c.token}</span><strong data-wrap-anywhere>{mint.tokenId}</strong></p> : null}{transaction ? <p><span>{c.transaction}</span>{explorer ? <a className={styles.transactionLink} href={explorer} target="_blank" rel="noreferrer" aria-label={explorerLabel}><strong data-wrap-anywhere>{transaction}</strong><ExternalLink aria-hidden="true" /></a> : <strong data-wrap-anywhere>{transaction}</strong>}</p> : null}{!mint.tokenId && !mint.txHash ? <p>{c.noFacts}</p> : null}</div></details>;
}

function FirstLikeStampCard({ firstReaction, locale, explorerBaseUrl, celebrityName }: {
  firstReaction: NonNullable<PassportDetail["firstReaction"]>;
  locale: AppLocale;
  explorerBaseUrl: string;
  celebrityName: string;
}) {
  const c = copy[locale];
  const [open, setOpen] = useState(false);
  const mobile = useMobileDetail();
  const titleId = useId();
  const Overlay = mobile ? BottomSheet : Drawer;
  const close = () => setOpen(false);
  const explorer = firstReaction.mintStatus === "minted" && firstReaction.txHash
    ? safeExplorerUrl(explorerBaseUrl, firstReaction.txHash)
    : null;
  const explorerLabel = firstReaction.txHash
    ? locale === "ko" ? `${c.firstReactionTransaction} ${firstReaction.txHash}, 등록 기록을 새 탭에서 열기` : translate(locale, localizedMessages.md4e04ec79dac, "{0} {1}, open registration record in a new tab", [c.firstReactionTransaction, firstReaction.txHash])
    : "";
  return <>
    <button type="button" className={`${styles.stampSlot} ${styles.stampButton}`} id="first-like-stamp" aria-label={c.firstReaction} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <div className={styles.stampArtwork}><StampArtwork type="first_reaction" locale={locale} issuedAt={firstReaction.issuedAt} decorative compact /></div>
      <strong>{c.firstReaction}</strong>
      <time className={styles.firstLikeDate} dateTime={firstReaction.issuedAt} aria-label={c.firstReactionDate}>{date(firstReaction.issuedAt, locale)}</time>
      <ChevronRight className={styles.stampChevron} aria-hidden="true" />
    </button>
    {open ? <Overlay open onClose={close} labelledBy={titleId} closeOnBackdrop backdropClassName={styles.detailBackdrop} contentClassName={styles.detailOverlay}>
      <h1 className={styles.visuallyHidden} id={titleId}>{c.stampDetail}</h1>
      <Frame locale={locale} presentation="overlay">
        <PageHeading title={c.stampDetail} back={<button className={styles.back} type="button" onClick={close} data-autofocus><X />{locale === "ko" ? "상세 닫기" : translate(locale, localizedMessages.m138c8f13f9bc, "Close details")}</button>} />
        <div className={styles.stampDetailLayout}>
          <section className={styles.stampFocus}>
            <span className={styles.momentLabel}>{celebrityName}</span>
            <div className={styles.stampArtwork}><StampArtwork type="first_reaction" locale={locale} celebrityName={celebrityName} issuedAt={firstReaction.issuedAt} /></div>
            <h2>{c.firstReaction}</h2><p>{date(firstReaction.issuedAt, locale)}</p>
            <div aria-live="polite"><DigitalStatus status={firstReaction.mintStatus} txHash={firstReaction.txHash} locale={locale} /></div>
          </section>
          <aside className={styles.stampFacts}>
            <h2>{locale === "ko" ? "이 순간의 기록" : translate(locale, localizedMessages.mb1bae3f5da54, "Moment record")}</h2>
            <dl><div><dt>{c.earnedOn}</dt><dd>{date(firstReaction.issuedAt, locale)}</dd></div><div><dt>{c.relatedActivity}</dt><dd>{c.firstReaction}</dd></div></dl>
            <details className={styles.disclosure}><summary>{c.digitalInfo}</summary><div>
              {explorer && firstReaction.txHash ? <p><span>{c.transaction}</span><a className={styles.transactionLink} href={explorer} target="_blank" rel="noreferrer" aria-label={explorerLabel}><strong data-wrap-anywhere>{maskHash(firstReaction.txHash)}</strong><ExternalLink aria-hidden="true" /></a></p> : <p>{c.noFacts}</p>}
            </div></details>
          </aside>
        </div>
      </Frame>
    </Overlay> : null}
  </>;
}

export function PassportDetailScreen({ id, explorerBaseUrl }: { id: string; explorerBaseUrl: string }) {
  const locale = usePageLocale(); const c = copy[locale]; const auth = usePrivy();
  const fanPageHref = sanitizeFanPageReturnTo(useSearchParams().get("returnTo"));
  const parse = useCallback((value: unknown) => parsePassport(value), []); const fetcher = useOwnedFanResource(`/api/passports/${encodeURIComponent(id)}?locale=${toContentLocale(locale)}&tierStages=1`, parse, auth, passportNeedsRefresh);
  return <Frame locale={locale}>{fetcher.state.status === "loading" ? <Skeleton detail locale={locale} /> : fetcher.state.status === "error" ? <StateMessage locale={locale} kind={fetcher.state.kind} retry={fetcher.retry} returnTo={`/passports/${id}?locale=${locale}`} /> : <><RefreshNotice failed={fetcher.refreshFailed} retry={fetcher.retry} locale={locale} /><PassportDetailView passport={fetcher.state.data} locale={locale} explorerBaseUrl={explorerBaseUrl} fanPageHref={fanPageHref} /></>}</Frame>;
}

/** The right-hand leaf: the mission book while the dukjil policy is on, otherwise the earned stamps stacked in order. Waits for the policy before choosing. */
function PassportStampFace({ passport, locale, stamps, community }: {
  passport: PassportDetail; locale: AppLocale;
  stamps: ReadonlyArray<{ id?: string; type: Parameters<typeof stampArtworkSrc>[0]; issuedAt: string }>;
  community: ReturnType<typeof useCommunityStamps>["state"];
}) {
  const dukjil = useDukjil();
  const records = useMemo(() => [
    ...stamps.flatMap(stamp => stamp.id ? [{ id: stamp.id, src: stampArtworkSrc(stamp.type), at: stamp.issuedAt }] : []),
    ...(community.status === "ready" ? community.data.stamps.filter(stamp => stamp.celebritySlug === passport.celebrity.slug).map(stamp => ({ id: stamp.id, src: communityStampThumb(stamp.kind), at: stamp.issuedAt })) : []),
  ].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), [stamps, community, passport.celebrity.slug]);
  const stampSrc = useCallback((id: string) => records.find(record => record.id === id)?.src ?? "/images/stamps/ink-v1/mission.webp", [records]);
  if (dukjil?.status === "off") return <StackedStampPages stamps={records} locale={locale} />;
  return <PassportMissionBook passportId={passport.id} creatorSlug={passport.celebrity.slug} locale={locale} stampSrc={stampSrc} />;
}

function PassportDetailView({ passport, locale, explorerBaseUrl, fanPageHref }: { passport: PassportDetail; locale: AppLocale; explorerBaseUrl: string; fanPageHref: string | null }) {
  const c = copy[locale];
  const communityStamps = useCommunityStamps(passport.celebrity.slug);
  const communityCount = creatorCommunityStampCount(communityStamps.state, passport.celebrity.slug);
  const avatarResource = useAvatar();
  useEffect(() => {
    const section = window.location.hash === "#activity" ? "activity" : window.location.hash === "#stamp-book" ? "stamp-book" : window.location.hash === "#tier-history" ? "tier-history" : null;
    if (!section) return;
    const frame = window.requestAnimationFrame(() => {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      document.getElementById(section)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [passport.id]);
  const stamps = [...passport.stamps].sort((left, right) => left.issuedAt.localeCompare(right.issuedAt) || left.id.localeCompare(right.id));
  const activities = [...passport.activities].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id));
  const stampRecords = stamps.map((stamp) => ({
    ...stamp,
    points: passport.activities.find((activity) => activity.stampId === stamp.id)?.points,
  }));
  const stampDisplay = passportStampDisplay({ ...passport, stamps: stampRecords });
  const totalStamps = stampDisplay.totalCount + communityCount;
  const stage = passport.score.stageProgress;
  const currentStageLabel = stage ? fanStageLabel(locale, stage.current) : passport.display.level;
  const nextStageLabel = stage?.next ? fanStageLabel(locale, stage.next) : null;
  const fanName = passport.owner.nickname?.trim() || passportBookText(locale, "noNickname");
  const creatorLinkLabel = locale === "ko" ? `${passport.celebrity.name} 최애 페이지 보기` : translate(locale, localizedMessages.m6c1e7c1ea0c2, "View {0} creator page", [passport.celebrity.name]);
  return <DukjilProvider slug={passport.celebrity.slug} locale={locale} hasPassport><PageHeading title={c.passports} back={fanPageHref ? <Link className={styles.back} href={fanPageHref as Route}><ArrowLeft aria-hidden="true" />{fanPageReturnLabel(locale, passport.celebrity.name)}</Link> : undefined} action={<div className={styles.headingActions}><FanAction variant="secondary" href={withLocale("/celebrities", locale)}>{c.discover}</FanAction><PassportXShare creator={passport.celebrity} locale={locale} /></div>} />
    <PassportDetailCard passport={passport} locale={locale} fanName={fanName} fallbackCount={totalStamps} starLabel={creatorLinkLabel}>
      <PassportBook label={dukjilText(locale, "missionBookTitle")}>
        <PassportStampFace passport={passport} locale={locale} stamps={stampDisplay.stamps} community={communityStamps.state} />
      </PassportBook>
    </PassportDetailCard>
    <FanTierJourney locale={locale} tier={passport.score.level} stage={stage} creatorName={passport.celebrity.name} currentLabel={currentStageLabel}
      topLabel={c.levelMax} nextAria={`${c.nextLevel}: ${nextStageLabel ?? ""}`}
      me={avatarResource.state.status === "ready" ? <Avatar avatar={avatarResource.state.avatar} imageUrl={avatarResource.state.imageUrl} label="" size={64} tier={passport.score.level} stageKey={stage?.current.key} /> : <AvatarPlaceholder size={64} />}
      summary={false}
      creator={<CreatorImage locale={locale} slug={passport.celebrity.slug} src={passport.celebrity.image.url} alt={passport.celebrity.image.alt} width={64} height={64} sizes="64px" presentation="avatar" position={passport.celebrity.image.position} photos={passport.celebrity.photos} />}>
      <div className={styles.heroFacts}><Link href="#activity"><FanNumber value={passport.score.points} size="lg" locale={locale} /><small>{c.score}</small></Link><HeroStampFact passportId={passport.id} fallback={totalStamps} locale={locale} /></div>
    </FanTierJourney>
    {passport.nextBenefit ? <section className={styles.nextBenefit} aria-labelledby="next-benefit-title"><div><span>{passport.nextBenefit.state === "eligible" ? passport.nextBenefit.allocationMode === "application_selection" ? c.participationReady : c.benefitReady : c.benefitLocked}</span><h2 id="next-benefit-title">{c.nextBenefit}: {passport.nextBenefit.title}</h2><p>{passport.nextBenefit.eligibilityLabel}</p>{passport.nextBenefit.missingConditions.length ? <ul>{passport.nextBenefit.missingConditions.map((condition, index) => <li key={`${condition.type}-${index}`}>{missingConditionText(condition, locale)}</li>)}</ul> : null}</div><Link href={withLocale(`/benefits/${passport.nextBenefit.id}`, locale)}>{c.viewBenefit}<ArrowRight aria-hidden="true" /></Link></section> : null}
    <div className={styles.recordColumns}><section id="tier-history" className={styles.section}><div className={styles.sectionHeading}><FanHeading as="h2">{tierHistoryCopy(locale).title}</FanHeading></div><TierHistoryList passportId={passport.id} locale={locale} /></section><section id="stamp-book" className={styles.section}>{stampDisplay.stamps.length ? <div className={styles.sectionHeading}><FanHeading as="h2">{c.stampBook}</FanHeading></div> : null}{stampDisplay.stamps.length ? <div className={styles.stampGrid}>{[...stampDisplay.stamps].sort((a, b) => a.issuedAt.localeCompare(b.issuedAt)).map((stamp) => { if (stamp.type === "first_reaction") return passport.firstReaction ? <FirstLikeStampCard key={stamp.id} celebrityName={passport.celebrity.name} firstReaction={passport.firstReaction} locale={locale} explorerBaseUrl={explorerBaseUrl} /> : null; const stampName = stampTypeLabel(locale, stamp.type); return <Link key={stamp.id} className={styles.stampSlot} href={withLocale(`/stamps/${stamp.id}`, locale)} scroll={false}><div className={styles.stampArtwork}><StampArtwork type={stamp.type} locale={locale} label={stampName} celebrityName={passport.celebrity.name} issuedAt={stamp.issuedAt} points={stamp.points} decorative compact /></div><strong>{stampName}</strong><span>{date(stamp.issuedAt, locale)}</span><ChevronRight className={styles.stampChevron} aria-hidden="true" /></Link>; })}</div> : null}<CommunityStampCollection locale={locale} creator={passport.celebrity.slug} resource={communityStamps} creatorNames={{ [passport.celebrity.slug]: passport.celebrity.name }}/></section>
    <section id="activity" className={styles.section}><div className={styles.sectionHeading}><FanHeading as="h2">{c.activity}</FanHeading></div>{activities.length ? <ol className={styles.timeline}>{activities.map((item) => <li key={item.id}><span className={styles.timelineDot} /><div><strong>{item.context.live ? item.context.live.linkable ? <Link href={withLocale(`/live/${item.context.live.slug}`, locale)}>{item.context.live.title}</Link> : item.context.live.title : item.display.type}</strong><time dateTime={item.occurredAt}>{item.display.type} · {date(item.occurredAt, locale)}</time></div><b><FanNumUnit>{item.points > 0 ? "+" : ""}{item.points} {c.points}</FanNumUnit></b></li>)}</ol> : <div className={styles.inlineEmpty}><CalendarDays /><div><strong>{c.noActivity}</strong></div></div>}</section></div>
    {passport.mint.tokenId || passport.mint.txHash ? <DigitalDisclosure mint={passport.mint} locale={locale} explorerBaseUrl={explorerBaseUrl} /> : null}</DukjilProvider>;
}

export function StampDetailScreen({ id, explorerBaseUrl, presentation = "page", onClose }: { id: string; explorerBaseUrl: string; presentation?: "page" | "overlay"; onClose?: () => void }) {
  const locale = usePageLocale(); const auth = usePrivy(); const parse = useCallback((value: unknown) => parseStamp(value), []);
  const fetcher = useOwnedFanResource(`/api/stamps/${encodeURIComponent(id)}?locale=${toContentLocale(locale)}`, parse, auth, stampNeedsRefresh);
  return <Frame locale={locale} presentation={presentation}>{fetcher.state.status === "loading" ? <Skeleton detail locale={locale} /> : fetcher.state.status === "error" ? <StateMessage locale={locale} kind={fetcher.state.kind} retry={fetcher.retry} returnTo={`/stamps/${id}?locale=${locale}`} /> : <><RefreshNotice failed={fetcher.refreshFailed} retry={fetcher.retry} locale={locale} /><StampDetailView stamp={fetcher.state.data} locale={locale} explorerBaseUrl={explorerBaseUrl} onClose={onClose} /></>}</Frame>;
}

function StampDetailView({ stamp, locale, explorerBaseUrl, onClose }: { stamp: StampDetail; locale: AppLocale; explorerBaseUrl: string; onClose?: () => void }) {
  const c = copy[locale]; return <><PageHeading title={c.stampDetail} back={onClose ? <button className={styles.back} type="button" onClick={onClose} data-autofocus><X />{locale === "ko" ? "상세 닫기" : translate(locale, localizedMessages.m138c8f13f9bc, "Close details")}</button> : <Link className={styles.back} href={withLocale(`/passports/${stamp.passport.id}`, locale)}><ArrowLeft />{c.backPassport}</Link>} />
    <div className={styles.stampDetailLayout}><section className={styles.stampFocus}><span className={styles.momentLabel}>{stamp.celebrity.name}</span><div className={styles.stampArtwork}><StampArtwork type={stamp.type as PassportStampType} locale={locale} label={stamp.display.type} celebrityName={stamp.celebrity.name} issuedAt={stamp.issuedAt} points={stamp.activity.points} /></div><h2>{stamp.display.type}</h2><p>{date(stamp.activity.occurredAt, locale)}</p><DigitalStatus status={stamp.mint.status} txHash={stamp.mint.txHash} locale={locale} /></section><aside className={styles.stampFacts}><h2>{locale === "ko" ? "이 순간의 기록" : translate(locale, localizedMessages.mb1bae3f5da54, "Moment record")}</h2><dl><div><dt>{c.earnedOn}</dt><dd>{date(stamp.issuedAt, locale)}</dd></div><div><dt>{c.activityDate}</dt><dd>{date(stamp.activity.occurredAt, locale)}</dd></div><div><dt>{c.reward}</dt><dd>+{stamp.activity.points} {c.points}</dd></div><div><dt>{c.relatedActivity}</dt><dd>{stamp.activity.context.live ? stamp.activity.context.live.linkable ? <Link href={withLocale(`/live/${stamp.activity.context.live.slug}`, locale)}>{stamp.activity.context.live.title}</Link> : stamp.activity.context.live.title : stamp.display.type}</dd></div></dl><DigitalDisclosure mint={stamp.mint} locale={locale} explorerBaseUrl={explorerBaseUrl} /></aside></div></>;
}

function useMobileDetail() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return mobile;
}

export function StampDetailOverlay({ id, explorerBaseUrl }: { id: string; explorerBaseUrl: string }) {
  const locale = usePageLocale();
  const router = useRouter();
  const mobile = useMobileDetail();
  const close = useCallback(() => router.back(), [router]);
  const Overlay = mobile ? BottomSheet : Drawer;
  return <Overlay open onClose={close} labelledBy="stamp-detail-overlay-title" closeOnBackdrop backdropClassName={styles.detailBackdrop} contentClassName={styles.detailOverlay}>
    <h1 className={styles.visuallyHidden} id="stamp-detail-overlay-title">{copy[locale].stampDetail}</h1>
    <StampDetailScreen id={id} explorerBaseUrl={explorerBaseUrl} presentation="overlay" onClose={close} />
  </Overlay>;
}
