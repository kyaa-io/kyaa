import { goodsMenuEnabled } from "@/features/groups/goods-menu-availability";
import { MileageDisplayProvider } from "@/i18n/mileage-display";
import { mileageDisplayEnabled } from "@/i18n/mileage-env";
import { DeferredMemberEventPopup } from "@/components/banner-slot/deferred-member-event-popup";
import { rewardedExchangeDecision } from "@/features/group-wallet/rewarded-config";
import { defaultShareImage, SITE_URL, NO_INDEX, isNoContentPath, isPrivatePath, isRehearsalPath, openGraphLocale } from "@/seo/metadata";
import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { Suspense } from "react";
import { LocalePackBoundary } from "../components/locale-pack-boundary";
import { LocaleProvider } from "../components/locale-provider";
import { CreatorNameSeed } from "../components/creator-name-seed";
import { dailyCreatorInputEnabled, dailyTabEnabled } from "../features/daily/domain/availability";
import { DailyReleaseProvider } from "../features/daily/ui/daily-release";
import { loadCreatorNameDirectory } from "../server/content/creator-name-directory";
import { luckyDrawEntryPreview } from "@/features/benefit/lucky-draw-entry";
import { LuckyDrawPreviewProvider } from "@/features/benefit/ui/lucky-draw-preview";
import { GroupsReleaseProvider } from "@/features/groups/ui/groups-release";
import { ChemiReleaseProvider } from "@/features/chemi/ui/chemi-release";
import { AccountSwitchReleaseProvider } from "@/features/auth/client/account-switch-release";
import { accountSwitchEnabled } from "@/features/auth/domain/account-switch-availability";
import { DocumentLocale } from "../components/document-locale";
import { ListVisit } from "@/features/dukjil/ui/list-visit";
import { FanNavigationProgress } from "@/components/fan-ui/fan-navigation-progress";
import { AuthRoot } from "@/features/auth/client/auth-root";
import { privySdkWantedByServer } from "@/features/auth/client/privy-sdk-demand";
import { FAN_SESSION_PRESENCE_COOKIE } from "@/server/auth/fan-session-cookie";
import { GoodsMenuProvider } from "@/features/groups/goods-menu";
import { AdRewardReleaseProvider } from "@/features/home/ui/ad-reward-release";
import { publicRuntimeConfig } from "../server/config/public-runtime-config";
import { isAwsHosting } from "../server/config/hosting";
import { EarlyRaffleLandingTracker } from "../features/analytics/client/early-raffle-landing";
import { AcquisitionSessionTracker } from "../features/analytics/client/acquisition-session-tracker";
import { OutboundLinkTracker } from "../features/analytics/client/outbound-link-tracker";
import { PageViewTracker } from "../features/analytics/client/page-view-tracker";
import { GoogleAnalytics } from "../features/analytics/client/google-analytics";
import { ANALYTICS_CONSENT_PREPAINT_SCRIPT } from "../features/analytics/client/analytics-consent";
import { AwsPerformanceTelemetry } from "../features/analytics/client/aws-performance-telemetry";
import { DeferredRootClients } from "../components/deferred-root-clients";
import { BYUS_BRAND_ICONS } from "./brand-icons";
import { LandingBrowserDialog } from "../components/landing-browser-dialog";
import { AuthTransitionBoundary } from "../components/auth-transition-boundary";
import { LoginStepGate } from "../components/login-step-gate";
import { PersistentFanLayout } from "@/components/fan-shell/persistent-fan-layout";
import { FanToastProvider } from "../components/fan-ui/fan-toast";
import { parseAppLocale, type AppLocale } from "../i18n/locales";
import { ADSENSE_SCRIPT_SRC } from "../security-headers";
import { adsenseUnits } from "../features/adsense/adsense-units";
import { AdsenseUnitsProvider } from "../features/adsense/ui/adsense-unit";
import "./globals.css";

const DESCRIPTIONS: Record<AppLocale, string> = {
  ko: "최애의 라이브와 함께한 순간을 팬 패스포트에 기록하세요.",
  en: "Record moments with each of your favorites in a Fan Passport.",
  mn: "Дуртай бүтээгч бүртэйгээ өнгөрүүлсэн мөчүүдээ фэн паспортод тэмдэглээрэй.",
  ja: "推しのライブと過ごした瞬間をFan Passportに記録しましょう。",
  "zh-Hans": "将与喜爱的艺人一起度过的直播时刻记录在Fan Passport中。",
  "zh-Hant": "將與喜愛的藝人一起度過的直播時刻記錄在Fan Passport中。",
  es: "Guarda en Fan Passport los momentos que viviste en los directos de tus artistas favoritos.",
  id: "Catat momen saat menonton siaran langsung idola favoritmu di Fan Passport.",
  vi: "Lưu lại những khoảnh khắc xem trực tiếp cùng nghệ sĩ bạn yêu thích trong Fan Passport.",
  th: "บันทึกช่วงเวลาที่ได้ชมไลฟ์ของศิลปินคนโปรดไว้ใน Fan Passport",
  pt: "Registe no Fan Passport os momentos das transmissões dos seus artistas favoritos.",
  fr: "Enregistrez dans Fan Passport les moments vécus pendant les directs de vos artistes préférés.",
  ru: "Записывайте моменты с каждым из ваших любимых персонажей в Fan Passport.",

};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const locale = parseAppLocale(requestHeaders.get("x-byus-locale"));
  return {
    metadataBase: new URL(SITE_URL),
    ...((isPrivatePath(requestHeaders.get("x-byus-pathname") ?? "") || isRehearsalPath(requestHeaders.get("x-byus-pathname") ?? "") || isNoContentPath(requestHeaders.get("x-byus-pathname") ?? "")) ? { robots: NO_INDEX } : {}),
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
      other: {
        ...(process.env.NAVER_SITE_VERIFICATION ? { "naver-site-verification": process.env.NAVER_SITE_VERIFICATION } : {}),
        ...(process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : {}),
      },
    },
    title: "꺄(Kyaa). Every Fan Moment Counts.", // hangul-ok: 상표 '꺄'(검색용 브랜드 표기)
    description: `꺄(Kyaa). ${DESCRIPTIONS[locale]}`, // hangul-ok: 상표 '꺄'(검색용 브랜드 표기)
    manifest: `/manifest.webmanifest?locale=${locale}`,
    icons: BYUS_BRAND_ICONS,
    appleWebApp: { capable: true, title: "kyaa", statusBarStyle: "default" },
    openGraph: { locale: openGraphLocale(locale), siteName: "kyaa", type: "website", images: [{ url: defaultShareImage(), width: 1200, height: 630, alt: "Kyaa. Every Fan Moment Counts." }] },
    twitter: { card: "summary_large_image", images: [{ url: defaultShareImage(), alt: "Kyaa. Every Fan Moment Counts." }] },
  };
}

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
  modal,
}: Readonly<{ children: React.ReactNode; modal: React.ReactNode }>) {
  const requestHeaders = await headers();
  const locale = parseAppLocale(requestHeaders.get("x-byus-locale"));
  const creatorNames = await loadCreatorNameDirectory();
  const rewardedExchange = rewardedExchangeDecision(process.env);
  const pageCarriesAdsense = process.env.KYAA_AD_CLICK_REWARD_ENABLED !== "true" && requestHeaders.get("x-byus-adsense") === "1";
  const { authProvider, privyAppId, appleLoginEnabled, testAccountLoginEnabled, ga4MeasurementId } = publicRuntimeConfig();
  // A browser with no sign-in cookie reading a page that is not about signing in gets no Privy SDK in its first HTML (it is added in the browser if a trace shows up).
  const privySdkWanted = privySdkWantedByServer({ pathname: requestHeaders.get("x-byus-pathname") ?? "", cookiePresent: (await cookies()).has(FAN_SESSION_PRESENCE_COOKIE), env: process.env });
  return (
    // The pre-paint script below may add data-analytics-consent to this element before React reads it.
    <html lang={locale} suppressHydrationWarning>
      {/* AdSense site ownership: the snippet in the server HTML head of every page, on kyaa.io only (proxy decides x-byus-adsense). */}
      {pageCarriesAdsense ? <head><script async src={ADSENSE_SCRIPT_SRC} crossOrigin="anonymous" /></head> : null}
      <body>
        {/* Before anything is painted: a visitor who already chose about visit statistics gets no consent bar and no room for it. */}
        {ga4MeasurementId ? <script dangerouslySetInnerHTML={{ __html: ANALYTICS_CONSENT_PREPAINT_SCRIPT }} /> : null}
        {rewardedExchange.enabled && <meta name="kyaa-rewarded-ad-unit" content={rewardedExchange.adUnit} />}
        <CreatorNameSeed names={creatorNames} />
        <ListVisit />
        <LocaleProvider initialLocale={locale}>
        <LocalePackBoundary locale={locale}>
        <GroupsReleaseProvider enabled={process.env.KYAA_GROUPS_ENABLED === "true"}>
        <ChemiReleaseProvider enabled={process.env.CHEMI_TAB === "true"}>
        <DailyReleaseProvider enabled={dailyTabEnabled()} creatorInput={dailyCreatorInputEnabled()}>
        <MileageDisplayProvider value={mileageDisplayEnabled()}>
        <GoodsMenuProvider enabled={goodsMenuEnabled()}>
        <AdRewardReleaseProvider enabled={process.env.KYAA_AD_CLICK_REWARD_ENABLED === "true"}>
        <AccountSwitchReleaseProvider enabled={accountSwitchEnabled({ APP_ENV: process.env.APP_ENV, NODE_ENV: process.env.NODE_ENV })}>
        <LuckyDrawPreviewProvider preview={luckyDrawEntryPreview(process.env)}>
        <Suspense fallback={null}><EarlyRaffleLandingTracker /></Suspense>
        <AdsenseUnitsProvider units={adsenseUnits(process.env, pageCarriesAdsense, isAwsHosting())}>
        <AuthRoot authProvider={authProvider} privyAppId={privyAppId} appleLoginEnabled={appleLoginEnabled} testAccountLoginEnabled={testAccountLoginEnabled} privySdkWanted={privySdkWanted}>
          <DeferredRootClients slot="before" />
          {isAwsHosting() && <AwsPerformanceTelemetry />}
          {/* Outside any Suspense boundary: the consent bar must be in the first piece of HTML, not revealed after it. */}
          {ga4MeasurementId && <GoogleAnalytics measurementId={ga4MeasurementId} />}
          <Suspense fallback={null}>
            <AcquisitionSessionTracker />
            <PageViewTracker />
            <OutboundLinkTracker />
            <LandingBrowserDialog locale={locale} />
          </Suspense>
          <Suspense fallback={null}>
            <DocumentLocale />
          </Suspense>
          <Suspense fallback={null}><FanNavigationProgress /></Suspense>
          <LoginStepGate><PersistentFanLayout><AuthTransitionBoundary modal={modal}>{children}</AuthTransitionBoundary></PersistentFanLayout></LoginStepGate>
          <Suspense fallback={null}><DeferredMemberEventPopup /></Suspense>
          <FanToastProvider />
          <DeferredRootClients slot="after" />
        </AuthRoot>
        </AdsenseUnitsProvider>
        </LuckyDrawPreviewProvider>
        </AccountSwitchReleaseProvider>
        </AdRewardReleaseProvider>
        </GoodsMenuProvider>
        </MileageDisplayProvider>
        </DailyReleaseProvider>
        </ChemiReleaseProvider>
        </GroupsReleaseProvider>
        </LocalePackBoundary>
        </LocaleProvider>
      </body>
    </html>
  );
}
