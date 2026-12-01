"use client";
import Link from "@/components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { ArrowUpRight, ChevronRight } from "@/components/fan-ui/fan-icons";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanBackAction } from "@/components/fan-ui/fan-back-action";
import { FanHeading, FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { EarnBadge, EarnBadgeCorner } from "@/features/dukjil/ui/earn-badge";
import type { AppLocale } from "@/i18n/locales";
import { brandHref, brandsHref } from "../domain/brand-href";
import type { CreatorBrand, CreatorCommerce } from "../domain/commerce";
import { BrandLogo } from "./brand-logo";
import { BroadcastList } from "./broadcast-list";
import { commerceCopy } from "./commerce-copy";
import { useBrandClick, useCreatorCommerce } from "./use-creator-commerce";
import styles from "./commerce.module.css";

const meta = (brand: CreatorBrand, locale: AppLocale) => [commerceCopy(locale)[brand.relationship], brand.category].filter(Boolean).join(" · ");

function Unready({ locale, error, retry }: { locale: AppLocale; error: boolean; retry: () => void }) {
  const t = commerceCopy(locale);
  return error ? <FanState inline compact kind="error" title={t.error} actions={<FanAction variant="text" onClick={retry}>{t.retry}</FanAction>} /> : <FanSkeletonRows rows={4} variant="post" />;
}

export function BrandListPage({ slug, creatorName, locale }: { slug: string; creatorName: string; locale: AppLocale }) {
  const { data, error, retry } = useCreatorCommerce(slug, locale);
  const t = commerceCopy(locale);
  return <div className={styles.page}>
    <div className={styles.titleBlock}>
      <FanBackAction locale={locale} fallbackHref={`/${slug}?locale=${locale}`} />
      <FanHeading as="h1">{creatorName} {t.brands}</FanHeading>
    </div>
    {!data ? <Unready locale={locale} error={error} retry={retry} /> : !data.brands.length ? <FanState kind="empty" title={t.noBrands} />
      : <FanSurface as="div" appearance="list"><ul>{data.brands.map(brand => <li key={brand.slug} data-row>
        <Link className={styles.brandRow} href={brandHref(slug, brand.slug, locale) as Route}>
          <BrandLogo src={brand.logoUrl} name={brand.name} size={48} />
          <span className={styles.brandRowText}><FanText role="item">{brand.name}</FanText><FanText role="meta">{meta(brand, locale)}</FanText></span>
          <ChevronRight className={styles.chevron} size={20} aria-hidden="true" />
        </Link>
      </li>)}</ul></FanSurface>}
  </div>;
}

/** The brand's outward links. The reward is once a brand a day, so one badge sits on the first link. */
function BrandLinks({ slug, brand, reward, locale }: { slug: string; brand: CreatorBrand; reward: CreatorCommerce["reward"]; locale: AppLocale }) {
  const t = commerceCopy(locale);
  const { click, paidNow } = useBrandClick(slug);
  const received = brand.received || paidNow.includes(brand.slug);
  const offered = !received && reward.remaining !== 0;
  return <div className={styles.links} data-outbound-campaign={slug} data-outbound-placement="content">
    {brand.links.map((link, index) => {
      const action = <span className={styles.linkHit} onClickCapture={() => click(brand.slug, link.key)} onAuxClickCapture={event => { if (event.button === 1) click(brand.slug, link.key); }}>
        <FanAction variant={index === 0 ? "primary" : "secondary"} external href={link.url} fullWidth ariaLabel={`${link.label}, ${t.newWindow}`} trailingIcon={<ArrowUpRight />}>{link.label}</FanAction>
      </span>;
      return <div key={link.key} data-brand-link={link.key}>{index === 0 ? <EarnBadgeCorner locale={locale} className={styles.linkCorner} points={offered ? reward.points : undefined}>{action}</EarnBadgeCorner> : action}</div>;
    })}
    {received ? <p className={styles.received} role="status"><EarnBadge variant="done" locale={locale} /></p> : null}
  </div>;
}

export function BrandDetailPage({ slug, brandSlug, locale }: { slug: string; brandSlug: string; locale: AppLocale }) {
  const { data, error, retry } = useCreatorCommerce(slug, locale);
  const t = commerceCopy(locale);
  const brand = data?.brands.find(item => item.slug === brandSlug);
  const shows = data ? [...data.upcoming, ...data.past].filter(item => item.brandSlug === brandSlug).slice(0, 6) : [];
  return <div className={styles.page}>
    <FanBackAction locale={locale} fallbackHref={brandsHref(slug, locale)} />
    {!data ? <Unready locale={locale} error={error} retry={retry} /> : !brand ? <FanState kind="empty" title={t.notFound} action={{ label: t.brands, href: brandsHref(slug, locale) }} /> : <>
      <div className={styles.brandIntro}>
        <BrandLogo src={brand.logoUrl} name={brand.name} size={72} />
        <div className={styles.brandRowText}><FanHeading as="h1">{brand.name}</FanHeading><FanText role="meta">{meta(brand, locale)}</FanText></div>
      </div>
      {brand.summary ? <FanText as="p" role="body" className={styles.summary}>{brand.summary}</FanText> : null}
      <BrandLinks slug={slug} brand={brand} reward={data.reward} locale={locale} />
      {brand.images.length > 0 && <ul className={styles.photos}>{brand.images.map(image => <li key={image.src} data-row><img src={image.src} alt={image.alt} loading="lazy" referrerPolicy="no-referrer" /></li>)}</ul>}
      {shows.length > 0 && <section data-outbound-campaign={slug} data-outbound-placement="content"><FanSectionHeader title={t.live} /><BroadcastList items={shows} locale={locale} /></section>}
    </>}
  </div>;
}
