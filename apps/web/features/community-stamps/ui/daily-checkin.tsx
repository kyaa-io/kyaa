"use client";

import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import type { AppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/features__community-stamps__ui__daily-checkin";
import { additionalLocales, translate, mongolianOrEnglish } from "@/i18n/messages";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { attendanceRecoverLabel } from "@/features/group-wallet/ui/attendance-copy";

import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { Check, RotateCcw } from "lucide-react";
import type { Route } from "next";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { useEffect, useMemo, useRef, useState } from "react";
import { notifyFanActivityUpdated } from "@/components/fan-ui/fan-activity-updates";
import {
  communityAwardResultSchema,
  communityStampKstDate,
} from "../domain/community-stamps";
import { communityStampAction, useCommunityStamps } from "./use-community-stamps";
import styles from "./daily-checkin.module.css";

type Locale = AppLocale;

const copy = {
  ko: {
    title: "오늘의 출석",
    
    loading: "출석 기록을 확인하고 있어요.",
    loadError: "출석 기록을 불러오지 못했어요.",
    retry: "다시 시도",
    login: "로그인하고 출석하기",
    action: "오늘 출석하기",
    pending: "출석 중…",
    earned: "오늘 출석 완료",
    awarded: "오늘의 출석 스탬프를 받았어요.",
    already: "오늘은 이미 출석했어요.",
    failed: "출석하지 못했어요. 다시 시도해 주세요.",
    wallet: "출석 스탬프를 받을 준비 중이에요. 잠시 후 다시 시도해 주세요.",
    auth: "로그인 정보를 다시 확인해 주세요.",
    count: (value: number) => `이번 달 ${value}일 출석`,
  },
  get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
    title: localizedMessages.me090b9615631[translationLocale],
    
    loading: localizedMessages.m1712f68ea709[translationLocale],
    loadError: localizedMessages.mfb55da6210ea[translationLocale],
    retry: localizedMessages.m498d300c7d14[translationLocale],
    login: localizedMessages.mc2c7e20f07af[translationLocale],
    action: localizedMessages.m0cee79a5453a[translationLocale],
    pending: localizedMessages.m01ff6d51a8b9[translationLocale],
    earned: localizedMessages.m586444eea398[translationLocale],
    awarded: localizedMessages.me1b97abc8909[translationLocale],
    already: localizedMessages.md5685335b511[translationLocale],
    failed: localizedMessages.m0edcb75338c8[translationLocale],
    wallet: localizedMessages.m9ca07fc0dbd7[translationLocale],
    auth: localizedMessages.m7e8a55c5e6d8[translationLocale],
    count: (value: number) => translate(translationLocale, localizedMessages.m155113217662, "{0} check-ins this month", [value]),
  })); },
  en: {
    title: "Today’s check-in",
    
    loading: "Checking your attendance.",
    loadError: "We couldn’t load your check-ins.",
    retry: "Try again",
    login: "Log in to check in",
    action: "Check in today",
    pending: "Checking in…",
    earned: "Checked in today",
    awarded: "You earned today’s check-in Stamp.",
    already: "You’ve already checked in today.",
    failed: "We couldn’t check you in. Please try again.",
    wallet: "Your check-in Stamp is getting ready. Please try again shortly.",
    auth: "Please check your login and try again.",
    count: (value: number) => `${value} check-in${value === 1 ? "" : "s"} this month`,
  },

  ...additionalLocales((translationLocale) => ({
    title: localizedMessages.me090b9615631[translationLocale],
    
    loading: localizedMessages.m1712f68ea709[translationLocale],
    loadError: localizedMessages.mfb55da6210ea[translationLocale],
    retry: localizedMessages.m498d300c7d14[translationLocale],
    login: localizedMessages.mc2c7e20f07af[translationLocale],
    action: localizedMessages.m0cee79a5453a[translationLocale],
    pending: localizedMessages.m01ff6d51a8b9[translationLocale],
    earned: localizedMessages.m586444eea398[translationLocale],
    awarded: localizedMessages.me1b97abc8909[translationLocale],
    already: localizedMessages.md5685335b511[translationLocale],
    failed: localizedMessages.m0edcb75338c8[translationLocale],
    wallet: localizedMessages.m9ca07fc0dbd7[translationLocale],
    auth: localizedMessages.m7e8a55c5e6d8[translationLocale],
    count: (value: number) => translate(translationLocale, localizedMessages.m155113217662, "{0} check-ins this month", [value]),
  }))
} as const;

function actionError(error: unknown, locale: Locale) {
  const code = error instanceof Error ? error.message : "";
  if (code === "COMMUNITY_STAMP_WALLET_NOT_READY") return copy[locale].wallet;
  if (code === "AUTHENTICATION_REQUIRED") return copy[locale].auth;
  return copy[locale].failed;
}

/** 날짜(YYYY-MM-DD)의 전날. 시간대 계산 없이 달력 날짜만 센다. */
function previousDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! - 1)).toISOString().slice(0, 10);
}

function nextKstMidnight(today: string) {
  const [year, month, day] = today.split("-").map(Number);
  return Date.UTC(year!, month! - 1, day! + 1) - 9 * 60 * 60 * 1000;
}

export function DailyCheckin({
  creator,
  locale,
  month,
  onCheckedDatesChange,
}: {
  creator: string;
  locale: Locale;
  month: string;
  onCheckedDatesChange: (dates: readonly string[]) => void;
}) {
  const auth = usePrivy();
  const ownerId = auth.user?.id;
  const t = copy[locale];

  useEffect(() => {
    onCheckedDatesChange([]);
  }, [auth.authenticated, auth.ready, creator, onCheckedDatesChange, ownerId]);

  if (!auth.ready) {
    return <section className={styles.panel} id="daily-checkin" aria-labelledby="daily-checkin-title"><div><h3 id="daily-checkin-title">{t.title}</h3><FanSkeleton width="60%" height={18} /><FanSkeletonStatus locale={locale} label={t.loading} /></div></section>;
  }
  if (!auth.authenticated) {
    const returnTo = `${creatorHomeHref(creator)}?locale=${locale}#daily-checkin`;
    return <section className={styles.panel} id="daily-checkin" aria-labelledby="daily-checkin-title"><div><h3 id="daily-checkin-title">{t.title}</h3></div><Link className={styles.primary} data-fan-action-emphasis="primary" href={`/login?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}` as Route}>{t.login}</Link></section>;
  }
  if (!ownerId) {
    return <section className={styles.panel} id="daily-checkin" aria-labelledby="daily-checkin-title"><div><h3 id="daily-checkin-title">{t.title}</h3><FanSkeleton width="60%" height={18} /><FanSkeletonStatus locale={locale} label={t.loading} /></div></section>;
  }
  return <OwnerDailyCheckin key={`${ownerId}:${creator}`} creator={creator} locale={locale} month={month} ownerId={ownerId} onCheckedDatesChange={onCheckedDatesChange} />;
}

function OwnerDailyCheckin({
  creator,
  locale,
  month,
  ownerId,
  onCheckedDatesChange,
}: {
  creator: string;
  locale: Locale;
  month: string;
  ownerId: string;
  onCheckedDatesChange: (dates: readonly string[]) => void;
}) {
  const auth = usePrivy();
  const resource = useCommunityStamps(creator);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  const inFlight = useRef(false);
  const t = copy[locale];
  const data = resource.state.status === "ready" ? resource.state.data : null;
  const checkedDates = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.stamps
      .filter((stamp) => stamp.kind === "daily_checkin" && stamp.celebritySlug === creator)
      .map((stamp) => communityStampKstDate(stamp.issuedAt)))].sort();
  }, [creator, data]);
  const checkedDatesKey = checkedDates.join(",");
  const checkedToday = data ? checkedDates.includes(data.today) : false;
  // 지난 출석은 있는데 어제도 오늘도 찍지 않았다면 오늘부터 다시 이어가는 사람이다(처음 온 사람은 기록이 없다).
  const missed = data !== null && checkedDates.length > 0 && !checkedToday && !checkedDates.includes(previousDate(data.today));
  const monthCount = checkedDates.filter((date) => date.startsWith(`${month}-`)).length;

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    onCheckedDatesChange(checkedDatesKey ? checkedDatesKey.split(",") : []);
  }, [checkedDatesKey, onCheckedDatesChange]);

  const serverToday = data?.today;
  useEffect(() => {
    if (!serverToday) return;
    const delay = Math.max(1_000, Math.min(nextKstMidnight(serverToday) - Date.now() + 1_000, 2_147_483_647));
    const timer = window.setTimeout(resource.retry, delay);
    return () => window.clearTimeout(timer);
  }, [serverToday, resource.retry]);

  async function checkIn() {
    if (inFlight.current || checkedToday) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await communityStampAction(auth.getAccessToken, "check-in", { creator }, (value) => communityAwardResultSchema.parse(value));
      if (!alive.current) return;
      setMessage(result.awarded ? t.awarded : t.already);
      resource.retry();
      notifyFanActivityUpdated(ownerId, ["community"]);
    } catch (error) {
      if (!alive.current) return;
      setFailed(true);
      setMessage(actionError(error, locale));
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }

  return <section className={styles.panel} id="daily-checkin" aria-labelledby="daily-checkin-title">
    <div className={styles.copy}>
      <h3 id="daily-checkin-title">{missed ? attendanceRecoverLabel(locale) : t.title}</h3>
      {resource.state.status === "loading"
        ? <><FanSkeleton width="60%" height={18} /><FanSkeletonStatus locale={locale} label={t.loading} /></>
        : resource.state.status === "error"
          ? <p role="alert">{t.loadError} <button className={styles.retry} type="button" onClick={resource.retry}><RotateCcw aria-hidden="true" />{t.retry}</button></p>
          : <p>{checkedToday ? <>{t.earned} </> : null}<span className={styles.count}>{t.count(monthCount)}</span></p>}
    </div>
    {resource.state.status === "ready" ? <button className={styles.primary} type="button" disabled={busy || checkedToday} onClick={() => void checkIn()}>
      {checkedToday ? <Check aria-hidden="true" /> : null}{busy ? t.pending : checkedToday ? t.earned : t.action}
    </button> : null}
    {message ? <p className={`${styles.message} ${failed ? styles.error : ""}`} role={failed ? "alert" : "status"}>{message}</p> : null}
  </section>;
}
