import { SIGNUP_RAFFLE_BANNER_ID } from "@/features/home/domain/signup-raffle-home-banner";
import type { HomeBanner } from "@/features/home/domain/home-banner";
import { signupRaffleEnabled } from "@/server/config/feature-flags";
import { readEntrantCount } from "@/server/signup-event/entrant-count";
import { readHomePublic } from "./home-public-reads";

export const signupRaffleBanner = (banner: { id: string; href?: string }) =>
  banner.id === SIGNUP_RAFFLE_BANNER_ID || banner.href?.split(/[?#]/)[0] === "/s/raffle";

export function readHomeCarouselBanners(locale: "ko" | "en", list: () => Promise<HomeBanner[]>) {
  const raffleEnabled = signupRaffleEnabled();
  return readHomePublic("homeBanners", locale, String(raffleEnabled), async () => {
    const banners = await list();
    if (!raffleEnabled) return banners.filter(banner => !signupRaffleBanner(banner));
    if (!banners.some(signupRaffleBanner)) return banners;
    const entrantCount = await readEntrantCount();
    return banners.map(banner => signupRaffleBanner(banner) ? { ...banner, entrantCount } : banner);
  });
}
