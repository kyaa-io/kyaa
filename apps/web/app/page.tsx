import { toContentLocale } from "@/i18n/locales";
import { parseAppLocale } from "@/i18n/locales";
import { settleHomeQuery } from "../components/home-query-stream";
import { measureHomeQuery } from "@/server/analytics/home-query-metrics";
import { createHomeBannerRepository } from "../server/content/home-banner-repository";
import { contentPageMetadata, pageCopy } from "@/seo/metadata";
import { homeStructuredData, serializeStructuredData } from "@/seo/structured-data";
import { StreamingGuestHome } from "../components/guest-home";
import { loadServerEnv } from "../server/config/env";
import { readHomeCarouselBanners, signupRaffleBanner } from "@/server/home/home-carousel-banners";
import { signupRaffleBannerAt } from "../features/home/domain/signup-raffle-home-banner";
import { signupRaffleEnabled, jjinfanGaugeEnabled } from "../server/config/feature-flags";
import { homeTopBanner } from "../server/config/home-top-banner";
import { createHomeGalleryRepository } from "../server/home-gallery/home-gallery-repository";
import { createHomeNoticeRepository } from "../server/home-notice/home-notice-repository";
import { cookies, headers } from "next/headers";
import { hasSignInCookie, loadHomeFanSeed } from "../server/rankings/home-fan-seed";
import { FIRST_STEPS_COOKIE, firstStepsDoneCookie } from "../features/onboarding/domain/first-steps";
import { EVENT_STRIP_COOKIE } from "../features/home/domain/event-day";
import { readHomePublic } from "../server/home/home-public-reads";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ locale?: string | string[] }> }) {
  const locale = parseAppLocale((await searchParams).locale);
  return contentPageMetadata({ path: "/", locale, ...pageCopy.home[locale] });
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ locale?: string | string[] }> }) {
  const locale = parseAppLocale((await searchParams).locale);
  const cookieStore = await cookies();
  const firstStepsDone = firstStepsDoneCookie(cookieStore.get(FIRST_STEPS_COOKIE)?.value);
  const closedEventStrip = cookieStore.get(EVENT_STRIP_COOKIE)?.value;
  const environment = loadServerEnv();
  const requestHeaders = await headers();
  const cookieHeader = requestHeaders.get("cookie");
  const signInCookie = hasSignInCookie(cookieHeader, environment.AUTH_PROVIDER);
  // Only a document load draws the member's list into the page; a move inside the app reads it in the browser as before.
  // Told apart by Accept: our service worker re-sends a page load with sec-fetch-dest "empty", while in-app moves ask for */*.
  const asksForDocument = requestHeaders.get("accept")?.includes("text/html") === true;
  const fanSeed = signInCookie && asksForDocument
    ? measureHomeQuery("homeFanSeed", () => loadHomeFanSeed(locale, cookieHeader)) : undefined;
  const bannerRepository = createHomeBannerRepository({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY });
  const noticeRepository = createHomeNoticeRepository({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY });
  const galleryRepository = createHomeGalleryRepository({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY });
  const contentLocale = toContentLocale(locale);
  const raffle = String(signupRaffleEnabled());
  const groups = String(process.env.KYAA_GROUPS_ENABLED === "true");
  // Every visitor of a locale gets the same public reads: one task reads each once per 30 s and keeps the last good answer when the database fails (12/02 incident).
  const queries = {
    // The stage of the raffle (open, waiting for the announcement, announced) is applied after the 30 s shared read, so a banner never lags the clock.
    homeBanners: settleHomeQuery(measureHomeQuery("homeBanners", async () => (await readHomeCarouselBanners(contentLocale, () => bannerRepository.list(contentLocale)))
      .flatMap(banner => { const shown = signupRaffleBannerAt(banner, locale); return shown ? [shown] : []; }))),
    homeSlots: settleHomeQuery(measureHomeQuery("homeSlots", async () => {
      const slots = await readHomePublic("homeSlots", contentLocale, raffle, async () => {
        const slots = await bannerRepository.listSlots(contentLocale, "home");
        if (signupRaffleEnabled()) return slots;
        return Object.fromEntries(Object.entries(slots).filter(([, banner]) => !banner || !signupRaffleBanner(banner)));
      });
      return Object.fromEntries(Object.entries(slots).flatMap(([slot, banner]) => { const shown = banner ? signupRaffleBannerAt(banner, locale) : banner; return shown === null ? [] : [[slot, shown]]; }));
    })),
    homeNotices: settleHomeQuery(measureHomeQuery("homeNotices", () => readHomePublic("homeNotices", contentLocale, "", async () => {
      const page = await noticeRepository.listPublished(contentLocale, { limit: 5 });
      const [items, news] = await Promise.all([noticeRepository.withThumbnails(contentLocale, page.items), noticeRepository.listPublished(contentLocale, { limit: 5, news: true }).catch(() => null)]);
      return { ...page, items, news: news?.items };
    }))),
    // The gallery pool has its own shared cache in the repository (PERF-HOME-GALLERY-CACHE-1202), with the same fallbacks.
    homeGallery: settleHomeQuery(measureHomeQuery("homeGallery", () => galleryRepository.listPublishedPool(contentLocale, { pages: 3 }))),
    homeShorts: settleHomeQuery(measureHomeQuery("homeShorts", () => readHomePublic("homeShorts", contentLocale, groups, () => galleryRepository.listShorts(contentLocale, { limit: 12 })))),
  };
  return <>
    <script
      id="byus-home-structured-data"
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeStructuredData(homeStructuredData()) }}
    />
    <StreamingGuestHome
      queries={queries}
      locale={locale}
      jjinfanGauge={jjinfanGaugeEnabled()}
      homeTop={homeTopBanner()}
      firstSteps={!firstStepsDone}
      closedEventStrip={closedEventStrip}
      reader={{ fanSeed, signInCookie }}
    />
  </>;
}
