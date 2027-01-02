import { goodsMenuEnabled } from "@/features/groups/goods-menu-availability";
import { inRaffleWindow, rafflePolicySchema } from "@/features/benefit/domain/signup-event";
import { readHomeCarouselBanners, signupRaffleBanner } from "@/server/home/home-carousel-banners";
import { GroupBenefitsScreen } from "@/features/groups/ui/group-benefits-screen";
import { parseAppLocale, toContentLocale } from "@/i18n/locales";
import { BenefitsScreen, type BenefitLocale } from "@/features/benefit/ui/benefit-screen";
import { cookies } from "next/headers";
import { loadServerSelectedBias } from "@/server/my/server-selected-bias";
import { loadServerEnv } from "@/server/config/env";
import { createHomeBannerRepository } from "@/server/content/home-banner-repository";
import { createHomeNoticeRepository } from "@/server/home-notice/home-notice-repository";

function locale(value: string | string[] | undefined): BenefitLocale { return parseAppLocale(value); }
/** 덕질배너1 (dukjil_mid) and 덕질배너2 (dukjil_side): the published banners of the 덕질 area, read in one request. A failed read is an empty area, so the tab draws no banner. */
async function dukjilBanners(locale: BenefitLocale) {
  try {
    const environment = loadServerEnv();
    return await createHomeBannerRepository({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY }).listSlots(toContentLocale(locale), "dukjil");
  } catch { return {}; }
}
/** 굿즈 탭 맨 아래 공지(대표 11/30 "허전해서 컨텐츠를"): 홈 공지 카드와 같은 최신 5건. 굿즈 메뉴가 꺼졌거나 못 읽으면 빈 목록(구역 없음). */
async function goodsNotices(locale: BenefitLocale) {
  if (!goodsMenuEnabled()) return [];
  try {
    const environment = loadServerEnv();
    const repository = createHomeNoticeRepository({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY });
    const page = await repository.listPublished(toContentLocale(locale), { limit: 5 });
    return await repository.withThumbnails(toContentLocale(locale), page.items);
  } catch { return []; }
}
async function goodsHotBanner(locale: BenefitLocale) {
  if (!goodsMenuEnabled()) return undefined;
  try {
    const environment = loadServerEnv();
    const repository = createHomeBannerRepository({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY });
    const contentLocale = toContentLocale(locale);
    const banners = await readHomeCarouselBanners(contentLocale, () => repository.list(contentLocale));
    const now = new Date();
    const rafflePolicy = rafflePolicySchema.parse({});
    return banners.find(banner => banner.category === "event"
      && (!banner.startsAt || Date.parse(banner.startsAt) <= now.getTime())
      && (!banner.endsAt || Date.parse(banner.endsAt) > now.getTime())
      && (!signupRaffleBanner(banner) || inRaffleWindow(now.toISOString(), rafflePolicy)));
  } catch { return undefined; }
}
function slug(value: string | string[] | undefined) { return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : undefined; }

export default async function BenefitsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  if(process.env.KYAA_GROUPS_ENABLED === "true") { const appLocale = locale(query.locale); const [initialHeart, banners, notices, hotBanner] = await Promise.all([loadServerSelectedBias(appLocale), dukjilBanners(appLocale), goodsNotices(appLocale), goodsHotBanner(appLocale)]); return <GroupBenefitsScreen locale={appLocale} initialHeart={initialHeart} signedOut={!(await cookies()).has("privy-session")} banner={banners.dukjil_mid} sideBanner={banners.dukjil_side} additionalSideBanners={[banners.dukjil_side_2, banners.dukjil_side_3]} notices={notices} hotBanner={hotBanner} />; }
  return <BenefitsScreen locale={locale(query.locale)} initialCelebrity={slug(query.celebrity)} />;
}
