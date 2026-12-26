"use client";

import { toContentLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/features__benefit__ui__my-raffles-screen";
import { additionalLocales, mongolianOrEnglish } from "@/i18n/messages";
import { raffleDiscoveryCopy } from "@/i18n/catalogs/features__benefit__ui__raffle-discovery";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { FanAppFrame, FanContentContainer, type FanLocale } from "@/components/fan-shell/fan-app-shell";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanBackAction } from "@/components/fan-ui/fan-back-action";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanState } from "@/components/fan-ui/fan-state";
import { fanUtilityCanvasClassName } from "@/components/fan-ui/fan-surface";
import { useOwnedFanResource } from "@/components/fan-ui/use-owned-fan-resource";
import { withLocalePath } from "@/components/locale-path";
import { ownedRaffleListSchema, type OwnedRaffleList } from "../domain/raffle-result";
import { HistoryTabs } from "@/features/groups/ui/history-tabs";
import { RaffleResultPanel } from "./raffle-result-panel";
import { FanLockedRows } from "@/components/fan-ui/fan-locked-value";
import { GuestLoginAction } from "@/features/my/ui/guest-login";
import { StanRaffleLists } from "@/features/groups/ui/stan-lucky-cheer";
import { useSelectedBias } from "@/features/selected-bias/ui/use-selected-bias";
import styles from "./my-raffles-screen.module.css";

const copy = {
  ko: {
    title: "응모 내역",
    back: "MY로 돌아가기",
    loading: "응모 내역을 불러오는 중이에요.",
    error: "응모 내역을 불러오지 못했어요.",
    errorHelp: "잠시 후 다시 확인해 주세요. 조회 실패는 미당첨을 뜻하지 않아요.",
    retry: "다시 확인",
    empty: "아직 응모 내역이 없어요.",
    emptyHelp: "응모권을 사용하면 결과와 수령 상태가 이곳에 표시돼요.",
    browse: "래플 둘러보기",
    login: "로그인하고 응모 내역 보기",
    more: "이전 응모 내역 더 보기",
    moreError: "이전 응모 내역을 불러오지 못했어요.",
  },
  get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
    title: localizedMessages.mc412268837ae[translationLocale],
    back: localizedMessages.mb16bc5bfc5ad[translationLocale],
    loading: localizedMessages.m3b09952f82f3[translationLocale],
    error: localizedMessages.m312f30447683[translationLocale],
    errorHelp: localizedMessages.m31e34298bff8[translationLocale],
    retry: localizedMessages.md2d596f0852b[translationLocale],
    empty: localizedMessages.m86d5ed79af68[translationLocale],
    emptyHelp: localizedMessages.m586b60f427f0[translationLocale],
    browse: localizedMessages.m6241311366fe[translationLocale],
    login: localizedMessages.m43e37be1dcda[translationLocale],
    more: localizedMessages.m8724421a50f0[translationLocale],
    moreError: localizedMessages.mb9c524bceae4[translationLocale],
  })); },
  en: {
    title: "Raffle history",
    back: "Back to MY",
    loading: "Loading your raffle history.",
    error: "We couldn’t load your raffle history.",
    errorHelp: "Try again shortly. A failed request does not mean you were not selected.",
    retry: "Check again",
    empty: "No raffle entries yet",
    emptyHelp: "After you use raffle tickets, results and collection status will appear here.",
    browse: "Browse raffles",
    login: "Log in to view raffle history",
    more: "Load earlier entries",
    moreError: "We couldn’t load earlier entries.",
  },

  ...additionalLocales((translationLocale) => ({
    title: localizedMessages.mc412268837ae[translationLocale],
    back: localizedMessages.mb16bc5bfc5ad[translationLocale],
    loading: localizedMessages.m3b09952f82f3[translationLocale],
    error: localizedMessages.m312f30447683[translationLocale],
    errorHelp: localizedMessages.m31e34298bff8[translationLocale],
    retry: localizedMessages.md2d596f0852b[translationLocale],
    empty: localizedMessages.m86d5ed79af68[translationLocale],
    emptyHelp: localizedMessages.m586b60f427f0[translationLocale],
    browse: localizedMessages.m6241311366fe[translationLocale],
    login: localizedMessages.m43e37be1dcda[translationLocale],
    more: localizedMessages.m8724421a50f0[translationLocale],
    moreError: localizedMessages.mb9c524bceae4[translationLocale],
  }))
} as const;

const AUTO_RETRY_MS = 1500;
const parseList = (body: unknown) => ownedRaffleListSchema.parse(body);

export function MyRafflesScreen({ locale }: { locale: FanLocale }) {
  const auth = usePrivy();
  const identityKey = `${auth.ready}:${auth.authenticated}:${auth.user?.id ?? "guest"}`;
  return <MyRafflesOwnerScreen key={identityKey} locale={locale} auth={auth} />;
}

function MyRafflesOwnerScreen({ locale, auth }: { locale: FanLocale; auth: ReturnType<typeof usePrivy> }) {
  const t = copy[locale];
  const bias = useSelectedBias(locale);
  const parse = useCallback((body: unknown) => parseList(body), []);
  const resource = useOwnedFanResource(auth.authenticated ? `/api/me/raffles?locale=${toContentLocale(locale)}` : null, parse, auth);
  const [extraPages, setExtraPages] = useState<OwnedRaffleList[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const loadRef = useRef<Promise<void> | null>(null);
  // A slow or briefly failed read answers once more before the screen says the history could not be read.
  const autoRetried = useRef(false);
  const [autoRetrying, setAutoRetrying] = useState(false);
  const failedRead = resource.state.status === "error" && resource.state.kind === "network";
  const { retry: retryRead } = resource;
  useEffect(() => {
    if (!failedRead || autoRetried.current) { setAutoRetrying(false); return; }
    autoRetried.current = true;
    setAutoRetrying(true);
    const timer = setTimeout(() => { retryRead(); setAutoRetrying(false); }, AUTO_RETRY_MS);
    return () => clearTimeout(timer);
  }, [failedRead, retryRead]);

  const nextCursor = resource.state.status === "ready"
    ? (extraPages.length > 0 ? extraPages[extraPages.length - 1].nextCursor : resource.state.data.nextCursor)
    : null;

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore || loadRef.current) return;
    const operation = (async () => {
      setLoadingMore(true);
      setMoreError(false);
      try {
        const token = await auth.getAccessToken();
        if (!token) throw new Error("Authentication required");
        const query = new URLSearchParams({ locale: toContentLocale(locale), cursor: nextCursor });
        const response = await fetch(`/api/me/raffles?${query.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) throw new Error("History unavailable");
        const page: OwnedRaffleList = parseList(await response.json());
        setExtraPages((current) => [...current, page]);
      } catch {
        setMoreError(true);
      } finally {
        setLoadingMore(false);
        loadRef.current = null;
      }
    })();
    loadRef.current = operation;
    await operation;
  }, [auth, loadingMore, locale, nextCursor]);

  const heading = (
    <header className={styles.heading}>
      <FanBackAction locale={locale} fallbackHref={withLocalePath("/my", locale)} />
      <FanHeading as="h1" variant="personal-page">{locale === "ko" ? "응모 결과" : raffleDiscoveryCopy[locale].myTitle}</FanHeading>
    </header>
  );

  let content;
  const skeleton = <FanSkeletonRows rows={3} variant="entity" ariaLabel={t.loading} />;
  if (!auth.ready) content = skeleton;
  else if (!auth.authenticated) {
    content = <section className={styles.guestList}><FanLockedRows rows={3} /><GuestLoginAction locale={locale} returnTo={withLocalePath("/my/raffles", locale)} variant="primary" fullWidth /></section>;
  } else if (resource.state.status === "loading" || autoRetrying) content = skeleton;
  else if (resource.state.status === "error") content = <FanState kind="error" title={t.error} description={t.errorHelp} actions={<FanAction variant="neutral" onClick={() => { setExtraPages([]); resource.retry(); }} leadingIcon={<RotateCcw />}>{t.retry}</FanAction>} />;
  else {
    const items = [...resource.state.data.items, ...extraPages.flatMap((page) => page.items)];
    content = items.length === 0 && !nextCursor
      ? <div className={styles.empty}>
          <FanState kind="empty" title={t.empty} action={{ label: t.browse, href: withLocalePath("/benefits", locale) }} />
          <StanRaffleLists locale={locale} bias={bias} className={styles.emptyLists} />
        </div>
      : <>
          <div className={styles.list}>{items.map((item) => <RaffleResultPanel key={`${item.campaignId}:${item.benefitId}`} result={item} locale={locale} ownerId={auth.user?.id} />)}</div>
          {moreError ? <p className={styles.moreError} role="alert">{t.moreError}</p> : null}
          {nextCursor ? <div className={styles.more}><FanAction variant="neutral" onClick={() => void loadMore()} disabled={loadingMore} ariaBusy={loadingMore}>{t.more}</FanAction></div> : null}
        </>;
  }

  return <FanAppFrame locale={locale} className={fanUtilityCanvasClassName} mainId="raffle-history-content" currentPath="/my/raffles">
    <FanContentContainer as="main" className={styles.main} id="raffle-history-content" tabIndex={-1}>
      {heading}
      <HistoryTabs locale={locale} active="participation" />
      {content}
    </FanContentContainer>
  </FanAppFrame>;
}
