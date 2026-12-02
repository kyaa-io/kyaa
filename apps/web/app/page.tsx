import { toContentLocale } from "@/i18n/locales";
import { parseAppLocale } from "@/i18n/locales";
import { settleHomeQuery } from "../components/home-query-stream";
import { measureHomeQuery } from "@/server/analytics/home-query-metrics";
import { createHomeBannerRepository } from "../server/content/home-banner-repository";
import { contentPageMetadata, pageCopy } from "@/seo/metadata";
import { homeStructuredData, serializeStructuredData } from "@/seo/structured-data";
import { StreamingGuestHome } from "../components/guest-home";
import { loadServerEnv } from "../server/config/env";
import { readEntrantCount } from "../server/signup-event/entrant-count";
import { SIGNUP_RAFFLE_BANNER_ID } from "../features/home/domain/signup-raffle-home-banner";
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

const signupRaffleBanner = (banner: { id: string; href?: string }) => banner.id === SIGNUP_RAFFLE_BANNER_ID || banner.href?.split("?")[0] === "/s/raffle";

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
    homeBanners: settleHomeQuery(measureHomeQuery("homeBanners", () => readHomePublic("homeBanners", contentLocale, raffle, async () => {
      const banners = await bannerRepository.list(contentLocale);
      // A raffle banner points at /s/raffle, which is closed while the server flag is off.
      if (!signupRaffleEnabled()) return banners.filter(banner => !signupRaffleBanner(banner));
      if (!banners.some(signupRaffleBanner)) return banners;
      const entrantCount = await readEntrantCount();
      return banners.map(banner => signupRaffleBanner(banner) ? { ...banner, entrantCount } : banner);
    }))),
    homeSlots: settleHomeQuery(measureHomeQuery("homeSlots", () => readHomePublic("homeSlots", contentLocale, raffle, async () => {
      const slots = await bannerRepository.listSlots(contentLocale, "home");
      if (signupRaffleEnabled()) return slots;
      return Object.fromEntries(Object.entries(slots).filter(([, banner]) => !banner || !signupRaffleBanner(banner)));
    }))),
    homeNotices: settleHomeQuery(measureHomeQuery("homeNotices", () => readHomePublic("homeNotices", contentLocale, "", async () => {
      const page = await noticeRepository.listPublished(contentLocale, { limit: 5 });
      return { ...page, items: await noticeRepository.withThumbnails(contentLocale, page.items) };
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
