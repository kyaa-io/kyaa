"use client";

import type { AppLocale } from "@/i18n/locales";
import { growthSignupCopy } from "@/i18n/growth-signup";
import { messages as localizedMessages } from "@/i18n/catalogs/components__home-entry-cards__managed-home-banner";
import { translate } from "@/i18n/messages";
import { getImageProps } from "next/image";
import { preload } from "react-dom";
import { useState, type CSSProperties } from "react";
import { bannerCategoryLabel } from "@/features/home/domain/banner-category";
import { isChemiPromoHref, isGuideBanner, localizedBannerHref, type HomeBanner } from "../../features/home/domain/home-banner";
import { FIRST_STEPS_BANNER_ID } from "../../features/home/domain/first-steps-home-banner";
import { PD_SHORTS_BANNER_ID, getPdNoticeAction } from "../../features/home/domain/pd-shorts-banner";
import { SIGNUP_RAFFLE_BANNER_ID } from "../../features/home/domain/signup-raffle-home-banner";
import { MISSIONBOOK_BANNER_ID } from "../../features/home/domain/missionbook-home-banner";
import { MissionbookLikeCount } from "../../features/home/ui/missionbook-like-count";
import { isAdminEventBanner } from "../../features/home/domain/event-banner-priority";
import { EventDayEyebrow } from "../../features/home/ui/event-day-eyebrow";
import motionStyles from "../fan-ui/event-blink.module.css";
import { liveEventLabel } from "../../features/home/domain/event-day";
import { FanText } from "../fan-ui/fan-text";
import { HomeHeroBanner } from "./home-hero-banner";
import { AdRewardBadge, useAdReward } from "@/features/home/ui/ad-reward";
import { SceneVideo } from "@/features/chemi/ui/scene-video";
import { bypassImageOptimization, homeHeroCampaignSizes, homeHeroSizes } from "../fan-ui/public-image-policy";
import styles from "./managed-home-banner.module.css";
import carouselStyles from "../guest-home.module.css";

const missionbookSizes = "(min-width: 1440px) 1360px, (min-width: 1024px) calc(100vw - 80px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)";

const entrantLabels: Record<AppLocale, string> = {
  ko: "현재 응모자 수 #명", en: "Current entrants: #", ja: "現在の応募者数 #人",
  "zh-Hans": "当前报名人数 #人", "zh-Hant": "目前報名人數 #人", es: "Participantes actuales: #",
  id: "Jumlah peserta saat ini: #", vi: "Số người hiện đã đăng ký: #", th: "ผู้สมัครขณะนี้ # คน",
  pt: "Participantes atuais: #", fr: "Participants à ce jour : #", ru: "Сейчас участников: #",
  mn: "Одоогийн оролцогчдын тоо: #",
};

const WIDE_ART_MIN_RATIO = 3.9;
// A slot-wide original is cover-fit to the slot height, so it is drawn about 4x the slot height wide (300 -> 1200 at 768, 272 -> 1088 at 1024, 344 -> 1376 at 1440).
const wideArtSizes = "(min-width: 1440px) 1376px, (min-width: 1280px) 1280px, (min-width: 1024px) 1088px, 1200px";

function BannerArtwork({ banner, priority, creatorWelcome, campaign, tabletMobile, wideArt }: { banner: HomeBanner; priority: boolean; creatorWelcome: boolean; campaign: boolean; tabletMobile: boolean; wideArt: boolean }) {
  const [failed, setFailed] = useState(false);
  const mobile = banner.mobileImage ?? banner.desktopImage;
  const propsFor = (asset: typeof mobile) => getImageProps({
    src: asset.url, alt: banner.alt, unoptimized: bypassImageOptimization(asset.url), width: asset.width, height: asset.height,
    // PERF-r5: sized to the 4차 hero slot (952 at 1440, beside the aside from 1024), the campaign art to its 46% column.
    sizes: wideArt && asset === banner.desktopImage ? wideArtSizes : [PD_SHORTS_BANNER_ID, MISSIONBOOK_BANNER_ID, SIGNUP_RAFFLE_BANNER_ID].includes(banner.id) ? missionbookSizes : campaign ? homeHeroCampaignSizes() : homeHeroSizes(),
  }).props;
  const desktopProps = propsFor(banner.desktopImage);
  const mobileProps = propsFor(mobile);
  const desktopMedia = creatorWelcome ? "(min-width: 768px) and (max-width: 1023px), (min-width: 1200px)" : tabletMobile ? "(min-width: 1024px)" : "(min-width: 768px)";
  if (priority) {
    // PERF-r5: the first slide's image is requested from the head, before the stylesheets and scripts. One asset (no mobile original) needs one
    // hint, its sizes covering every width; two assets get one hint per <picture> source, the mobile media the exact complement of the source's.
    preload(desktopProps.src, { as: "image", fetchPriority: "high", imageSrcSet: desktopProps.srcSet, imageSizes: desktopProps.sizes, ...(banner.mobileImage ? { media: desktopMedia } : {}) });
    if (banner.mobileImage) preload(mobileProps.src, { as: "image", fetchPriority: "high", imageSrcSet: mobileProps.srcSet, imageSizes: mobileProps.sizes, media: creatorWelcome ? "(max-width: 767px), (min-width: 1024px) and (max-width: 1199px)" : tabletMobile ? "(max-width: 1023px)" : "(max-width: 767px)" });
  }
  if (failed) return <div className={styles.unavailable} data-banner-image-unavailable />;
  const { video } = banner;
  return <>
    <picture className={styles.artwork} data-mobile-fallback={!banner.mobileImage}>
      <source media={desktopMedia} srcSet={desktopProps.srcSet ?? desktopProps.src} sizes={desktopProps.sizes} />
      {/* getImageProps supplies Next's optimized image sources for the responsive picture. */}
      <img {...mobileProps} alt={banner.alt} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} onError={() => setFailed(true)} />
    </picture>
    {/* The picture stays underneath as the poster; each loop loads only at the width that shows it (hidden layers never intersect). */}
    {video && <span className={styles.motion} data-banner-video={video.mobile ? "desktop" : "all"}><SceneVideo src={video.desktop} /></span>}
    {video?.mobile && <span className={styles.motion} data-banner-video="mobile"><SceneVideo src={video.mobile} /></span>}
  </>;
}

export function ManagedHomeBanner({ banner, locale, priority = false, liveEvent = false, fullBleed = false }: { banner: HomeBanner; locale: AppLocale; priority?: boolean; liveEvent?: boolean; fullBleed?: boolean }) {
  const gggiCampaign = banner.id === "8bf2f180-cb32-4f00-93e2-e84b570ad450";
  const guideArt = isGuideBanner(banner);
  const chemi = guideArt && isChemiPromoHref(banner.href);
  const raffle = banner.id === SIGNUP_RAFFLE_BANNER_ID;
  const [beforeCount, afterCount] = entrantLabels[locale].split("#");
  const missionbook = banner.id === MISSIONBOOK_BANNER_ID;
  const creatorWelcome = banner.kind === "announcement" && banner.celebrityId !== null && banner.desktopImage.width === banner.desktopImage.height;
  const pdAction = banner.id === PD_SHORTS_BANNER_ID ? getPdNoticeAction(locale) : undefined;
  const reward = useAdReward(banner);
  const kind = banner.id === PD_SHORTS_BANNER_ID ? "photo" : chemi ? "chemi" : raffle ? "raffle" : missionbook ? "missionbook" : ["/s/x", "/follow"].includes(banner.href.split("?")[0]) ? "mission" : gggiCampaign ? "campaign" : creatorWelcome ? "welcome" : guideArt ? "art" : "live";
  // 768-1023 right column (about 1.1~1.6:1 at 300px tall): a wide desktop original leaves 40% of the column as edge fill (12/18 NCHIVE 338x169 in 338x300).
  // A portrait mobile original keeps its subject in the upper part (its lower part sits under the mobile caption), so it fills the box there instead.
  const mobileAsset = banner.mobileImage;
  const tabletMobile = !fullBleed && !banner.video && ["live", "mission", "raffle"].includes(kind) && !!mobileAsset && mobileAsset.height > mobileAsset.width && banner.desktopImage.width > banner.desktopImage.height;
  // A desktop original at least as wide as the slot itself (4:1 against the 2.4~4:1 slots from 768px) fills the whole slot with the copy over its plain wall,
  // so no picture box and no stretched edge band show (WAVE-R2-BANNER-FRAMING-R3-1222). Narrower originals keep the right-column box above.
  const wideArt = !fullBleed && !banner.video && ["live", "mission", "raffle"].includes(kind) && banner.desktopImage.width / banner.desktopImage.height >= WIDE_ART_MIN_RATIO;
  const artwork = <BannerArtwork key={`${banner.desktopImage.id}:${banner.mobileImage?.id ?? ""}`} banner={banner} priority={priority} creatorWelcome={creatorWelcome} campaign={gggiCampaign} tabletMobile={tabletMobile} wideArt={wideArt} />;
  // 768px+ right column: a 16px copy of the artwork (each edge pixel averages a wide strip, so the stretched band reads as soft colour, not stripes) whose outer row and column are stretched to fill what the picture box leaves (home-hero-banner.module.css).
  const edgeOf = (asset: HomeBanner["desktopImage"]) => `url(${JSON.stringify(getImageProps({ src: asset.url, alt: "", unoptimized: bypassImageOptimization(asset.url), width: 16, height: Math.max(1, Math.round(16 * asset.height / asset.width)) }).props.src)})`;
  // The creator welcome shows its mobile original at 1024-1199, a tablet-mobile banner at 768-1023 (BannerArtwork desktopMedia), so that range takes the mobile ratio and edge.
  const welcomeMobile: Record<string, string> = (creatorWelcome || tabletMobile) && banner.mobileImage ? { "--art-ratio-alt": `${banner.mobileImage.width} / ${banner.mobileImage.height}`, "--art-edge-alt": edgeOf(banner.mobileImage) } : {};
  return <div className={styles.root} style={{ "--art-ratio": `${banner.desktopImage.width} / ${banner.desktopImage.height}`, "--art-edge": edgeOf(banner.desktopImage), ...welcomeMobile } as CSSProperties} data-managed-home-banner={banner.id} data-ad-banner={banner.category === "ad" ? banner.id : undefined} data-ad-placement={banner.category === "ad" ? "home_hero" : undefined} data-signup-raffle={raffle || undefined} data-creator-welcome={creatorWelcome} data-guide-art={guideArt && !chemi || undefined} data-chemi-art={chemi || undefined} data-missionbook={missionbook || undefined} data-first-steps={banner.id === FIRST_STEPS_BANNER_ID || undefined} data-gggi-campaign={gggiCampaign || undefined} data-tablet-mobile={tabletMobile || undefined} data-wide-art={wideArt || undefined}>
    {banner.entrantCount != null && (raffle || banner.href.split("?")[0] === "/s/raffle") && <FanText role="meta" className={styles.entrantBadge}>{beforeCount}<FanText role="label" as="strong">{banner.entrantCount.toLocaleString(locale)}</FanText>{afterCount}</FanText>}
    <HomeHeroBanner fullBleed={fullBleed} wideArt={wideArt} imageBadge={liveEvent ? <span className={`${carouselStyles.carouselPill} ${styles.liveEvent} ${motionStyles.eventBlink}`} data-motion="home-live-event">{liveEventLabel(locale)}</span> : undefined} kind={kind} image={creatorWelcome && !fullBleed ? artwork : null} fullImage={creatorWelcome && !fullBleed ? undefined : artwork}
      eyebrow={chemi ? (locale === "ko" ? "케미 베타" : "Chemi beta") : isAdminEventBanner(banner) ? <EventDayEyebrow locale={locale} /> : banner.category && ['event','group','fanpage','ad'].includes(banner.category) || guideArt ? bannerCategoryLabel(banner.category ?? "guide", locale) : gggiCampaign ? "GGGI × CHANGHA" : banner.kind === "regular_live" ? (locale === "ko" ? "정기 방송" : translate(locale, localizedMessages.me0d4dde550fa, "Regular LIVE")) : (locale === "ko" ? "kyaa 소식" : translate(locale, localizedMessages.m11331552a52b, "kyaa news"))}
      title={banner.title} description={missionbook ? <MissionbookLikeCount locale={locale} tone="banner" /> : banner.description}
      eyebrowBadge={<AdRewardBadge mark={reward.mark} locale={locale} />} href={pdAction?.href ?? localizedBannerHref(banner.href, locale)} onClick={reward.claim}
      actionLabel={pdAction?.label ?? (banner.href.split(/[?#]/)[0] === "/s/raffle" && !banner.aftercare ? growthSignupCopy[locale].enter : banner.ctaLabel)} />
  </div>;
}
