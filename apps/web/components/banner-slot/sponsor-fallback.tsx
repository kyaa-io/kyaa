"use client";

import { useBannerSlots } from "./banner-slot-source";
import { ThinBanner } from "@/features/home/ui/home-thin-banner";
import { useAdRewardRelease } from "@/features/home/ui/ad-reward-release";
import { isSameBannerCampaign, type HomeBanner } from "@/features/home/domain/home-banner";
import type { AppLocale } from "@/i18n/locales";

const placements = ["home_mid", "home_below_board", "dukjil_mid", "dukjil_side", "board_side", "groups_sidebar"] as const;
type Placement = (typeof placements)[number];
// The mid slots draw no words, so their pictures carry the title, line and button themselves. The borrowed band lays HTML words over its picture, and a picture with words in it would show them twice.
const wordsInArtPlacements: readonly string[] = ["home_mid", "dukjil_mid"];

export function SponsorFallback({ locale, placement, exclude = [], enabled = true, horizontal = false, minimum = 1 }: {
  locale: AppLocale;
  placement: Placement;
  exclude?: readonly HomeBanner[];
  enabled?: boolean;
  horizontal?: boolean;
  minimum?: number;
}) {
  const active = useAdRewardRelease() && enabled;
  const home = useBannerSlots("home", locale, active);
  const dukjil = useBannerSlots("dukjil", locale, active);
  if (!active) return null;

  const pool: HomeBanner[] = [];
  for (const banner of [...Object.values(home), ...Object.values(dukjil)]) {
    if (banner?.category === "ad" && !(horizontal && wordsInArtPlacements.includes(banner.placement ?? "")) && ![...exclude, ...pool].some(shown => isSameBannerCampaign(shown, banner, locale))) {
      pool.push(banner);
    }
  }
  if (pool.length < minimum) return null;
  // Rotate daily in KST and stagger placements so all slots do not lead with the same sponsor.
  const day = Math.floor((Date.now() + 9 * 3_600_000) / 86_400_000);
  const banner = pool[(day + placements.indexOf(placement)) % pool.length]!;
  return <ThinBanner key={banner.id} banner={banner} locale={locale} size={horizontal ? "borrowed-ad" : "sidebar-ad"} adPlacement={placement} />;
}
