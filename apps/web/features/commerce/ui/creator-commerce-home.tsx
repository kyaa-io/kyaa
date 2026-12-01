"use client";
import Link from "@/components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanText } from "@/components/fan-ui/fan-text";
import { viewAllText } from "@/features/media/ui/gallery-copy";
import type { AppLocale } from "@/i18n/locales";
import { brandHref, brandsHref } from "../domain/brand-href";
import { BrandLogo } from "./brand-logo";
import { BroadcastList } from "./broadcast-list";
import { commerceCopy } from "./commerce-copy";
import { YouTubeLiveNow } from "./youtube-live-now";
import { useCreatorCommerce } from "./use-creator-commerce";
import styles from "./commerce.module.css";

const HOME_BROADCASTS = 3;

/** The fan page home's brand row and live-show list. A page without brands or broadcasts draws nothing. */
export function CreatorCommerceHome({ slug, locale }: { slug: string; locale: AppLocale }) {
  const { data } = useCreatorCommerce(slug, locale);
  const t = commerceCopy(locale);
  if (!data || (!data.brands.length && !data.upcoming.length && !data.past.length)) return null;
  const shows = data.upcoming.length ? data.upcoming : data.past;
  return <>
    {data.brands.length > 0 && <section data-creator-brands={slug}>
      <FanSectionHeader title={t.brands} action={{ label: viewAllText(locale), href: brandsHref(slug, locale) }} />
      <FanScrollRow className={styles.brandRail} locale={locale} label={t.brands}>{data.brands.map(brand => <li key={brand.slug} data-row>
        <Link className={styles.brandTile} href={brandHref(slug, brand.slug, locale) as Route}>
          <BrandLogo src={brand.logoUrl} name={brand.name} size={96} />
          <FanText role="label" className={styles.clamp}>{brand.name}</FanText>
        </Link>
      </li>)}</FanScrollRow>
    </section>}
    {shows.length > 0 && <section data-creator-broadcasts={slug} data-outbound-campaign={slug} data-outbound-placement="content">
      <FanSectionHeader title={data.upcoming.length ? t.live : t.pastLive} action={{ label: t.calendar, href: `/${slug}?tab=calendar&locale=${locale}` }} />
      <BroadcastList items={shows.slice(0, HOME_BROADCASTS)} locale={locale} />
    </section>}
  </>;
}

/** The top of the home column: the YouTube player, only on a page that turned it on. */
export function CreatorLiveSlot({ slug, locale }: { slug: string; locale: AppLocale }) {
  return useCreatorCommerce(slug, locale).data?.youtubeLive ? <YouTubeLiveNow slug={slug} locale={locale} /> : null;
}
