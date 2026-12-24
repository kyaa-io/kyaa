"use client";
import type { CSSProperties } from "react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { bannerCategoryLabel } from "@/features/home/domain/banner-category";
import { bannerArtFor, isWordlessBannerArt, localizedBannerHref, type BannerArt, type HomeBanner } from "@/features/home/domain/home-banner";
import { getPdNoticeAction, PD_SHORTS_BANNER_ID } from "@/features/home/domain/pd-shorts-banner";
import type { AppLocale } from "@/i18n/locales";
import { AdRewardBadge, useAdReward } from "./ad-reward";
import styles from "./home-thin-banner.module.css";

/**
 * One picture, no words laid over it, the whole strip is the link. 358×90 on 390, 1360×120 on 1440 (artwork 716×180 and 2720×240).
 * `size="mid"` is the 덕질배너1 row of the 덕질 tab: the 찐팬100 row's box, 358×160 on 390 and 1360×240 from 768 (artwork 716×320 and 2720×480), no margin of its own, fixed ratio.
 * `size="home-mid"` is the 홈배너2 row under the notices on the home: 358×128 on 390 and 1360×160 from 768 (artwork 1432×512 and 2720×320), no margin of its own.
 * Its box takes the ratio of the picture it shows (so an older, taller picture is not cropped while the artwork is being replaced); the CSS values are only the defaults. 덕질 does not use it.
 * `size="side"` is the 덕질배너2 column of the 덕질 tab on PC: 360×600 (artwork 720×1200, one image, no phone artwork), drawn only by a parent that shows it from 1280.
 * Ad sizes pick the banner picture closest to their box (`bannerArtFor`): side 3:5, sidebar 1:1, a borrowed band wide ≈7:1 from 1024 and landscape ≈2.24:1 below.
 * A borrowed ad with landscape pictures fills the band like `below-ranking-ad`; one with only a tall picture keeps the words-left, picture-right card.
 */
const isLandscape = (art: BannerArt) => art.width >= art.height * 1.5;

export function ThinBanner({ banner, locale, sponsored = false, size = "thin", adPlacement }: { banner: HomeBanner; locale: AppLocale; sponsored?: boolean; size?: "thin" | "mid" | "home-mid" | "side" | "below-ranking-ad" | "sidebar-ad" | "borrowed-ad"; /** The measured ad slot when it is not the banner's own (the board rail and the groups sidebar borrow other slots' banners). */ adPlacement?: string }) {
  const pdAction = size === "sidebar-ad" && banner.id === PD_SHORTS_BANNER_ID ? getPdNoticeAction(locale) : undefined;
  const href = pdAction?.href ?? localizedBannerHref(banner.href, locale);
  const external = !href.startsWith("/");
  const ad = sponsored || banner.category === "ad";
  const band = size === "borrowed-ad" && isLandscape(bannerArtFor(banner, 2720 / 384)) && isLandscape(bannerArtFor(banner, 716 / 320));
  const [wide, narrow]: [BannerArt, BannerArt] =
    size === "side" ? [bannerArtFor(banner, 3 / 5), bannerArtFor(banner, 3 / 5)]
    : size === "sidebar-ad" ? [bannerArtFor(banner, 1), bannerArtFor(banner, 1)]
    : band ? [bannerArtFor(banner, 2720 / 384), bannerArtFor(banner, 716 / 320)]
    : size === "borrowed-ad" ? [bannerArtFor(banner, 4), bannerArtFor(banner, 1)]
    : [banner.desktopImage, banner.mobileImage ?? banner.desktopImage];
  const picture = <picture>
    {size !== "sidebar-ad" && <source media={size === "side" ? "(min-width: 80rem)" : size === "thin" || band ? "(min-width: 64rem)" : "(min-width: 48rem)"} srcSet={wide.url} width={wide.width} height={wide.height} />}
    <img src={size === "side" ? undefined : narrow.url} width={narrow.width} height={narrow.height} alt={banner.alt || banner.title} loading="lazy" decoding="async" />
  </picture>;
  const reward = useAdReward(banner);
  const tag = ad ? <FanTag tone="neutral">{bannerCategoryLabel("ad", locale)}</FanTag> : null;
  const mark = tag || reward.mark ? <span className={styles.marks}><AdRewardBadge mark={reward.mark} locale={locale} />{tag}</span> : null;
  const compactAd = size === "below-ranking-ad" || size === "sidebar-ad" || size === "borrowed-ad";
  // A side picture without words (the portrait or square one) fills the column and carries the copy at its bottom on a dark shade; the older side pictures have their words drawn in.
  const sideCopy = size === "side" && isWordlessBannerArt(banner, wide);
  const content = compactAd || sideCopy ? <>
    <span className={sideCopy ? `${styles.adCopy} ${styles.sideCopy}` : styles.adCopy}>
      <span className={styles.adLabels}>{tag}{reward.mark && <AdRewardBadge mark={reward.mark} locale={locale} />}</span>
      <FanText as="strong" role="item">{banner.title}</FanText>
      {/* The ratio pictures of a sponsor carry no words, so its one line is drawn here instead (band and side copy only). */}
      {(band || sideCopy) && banner.description && <FanText role="meta" className={styles.adDescription}>{banner.description}</FanText>}
      <FanText role="meta">{pdAction?.label ?? banner.ctaLabel}</FanText>
    </span>
    {picture}
  </> : <>{picture}{mark}</>;
  const sizeClass = band ? `${styles.stripAd} ${styles.borrowedBand}` : { thin: "", mid: styles.stripMid, "home-mid": styles.stripHomeMid, side: styles.stripSide, "below-ranking-ad": styles.stripAd, "sidebar-ad": styles.sidebarAd, "borrowed-ad": styles.borrowedAd }[size];
  const midRatio = size === "home-mid" ? { "--strip-narrow-ratio": `${narrow.width} / ${narrow.height}`, "--strip-wide-ratio": `${wide.width} / ${wide.height}` } as CSSProperties : undefined;
  return <div className={[styles.strip, sizeClass].filter(Boolean).join(" ")} style={midRatio} data-home-thin-banner data-banner-id={banner.id} data-ad-banner={ad ? banner.id : undefined} data-ad-placement={ad ? adPlacement ?? banner.placement : undefined} data-banner-size={size} data-banner-art={band ? "band" : sideCopy ? "side-copy" : undefined}>
    {external
      ? <a className={styles.link} href={href} target="_blank" rel={ad ? "sponsored noopener noreferrer" : "noopener noreferrer"} data-outbound-placement="content" data-outbound-kind="external" onClick={reward.claim}>{content}</a>
      : <Link className={styles.link} href={href as Route} onClick={reward.claim}>{content}</Link>}
  </div>;
}
