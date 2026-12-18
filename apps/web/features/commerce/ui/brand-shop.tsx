"use client";
import type { CSSProperties } from "react";
import type { Route } from "next";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { ArrowUpRight } from "@/components/fan-ui/fan-icons";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanNumUnit } from "@/components/fan-ui/fan-num-unit";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { EarnBadgeCorner } from "@/features/dukjil/ui/earn-badge";
import { viewAllText } from "@/features/media/ui/gallery-copy";
import type { AppLocale } from "@/i18n/locales";
import type { ShopProduct } from "../domain/shop";
import { shopCopy } from "./shop-copy";
import { useBrandShop, useHasBrandShop } from "./use-brand-shop";
import { useBrandClick, useCreatorCommerce } from "./use-creator-commerce";
import styles from "./brand-shop.module.css";

const PREVIEW = 4;
const enter = (index: number) => ({ "--enter-index": Math.min(index, 8) }) as CSSProperties;
const host = (url: string) => new URL(url).host.replace(/^www\./, "");
/** Feed date: `12. 18. 12:00`, Korea time. */
function syncedLabel(value: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.month}. ${parts.day}. ${parts.hour}:${parts.minute}`;
}
/** The store sees which product a kyaa visit came for (utm_content=shop.<product number>). The shared outbound tracking keeps
 * a utm_content that is already there and adds the rest. */
function productHref(product: ShopProduct) {
  const url = new URL(product.url);
  if (!url.searchParams.has("utm_content")) url.searchParams.set("utm_content", `shop.${product.id}`);
  return url.toString();
}

function ProductCard({ product, index, locale }: { product: ShopProduct; index: number; locale: AppLocale }) {
  const t = shopCopy(locale);
  const label = [product.name, product.price, t.view, t.newWindow].filter(Boolean).join(", ");
  return <li data-row className={styles.item} style={enter(index)} data-shop-product={product.id}>
    <FanSurface as="div" appearance="list" className={styles.card}>
      <Link className={styles.link} href={productHref(product) as Route} target="_blank" rel="noopener noreferrer" aria-label={label}>
        <span className={[styles.photo, product.soldOut ? styles.soldOut : ""].filter(Boolean).join(" ")} data-shop-photo="">
          {product.imageUrl ? <img src={product.imageUrl} alt="" width={850} height={1200} loading={index < 4 ? "eager" : "lazy"} referrerPolicy="no-referrer" /> : null}
        </span>
        <span className={styles.panel}>
          {product.isNew || product.soldOut ? <span className={styles.tags}>
            {product.isNew ? <FanTag tone="fan">NEW</FanTag> : null}
            {product.soldOut ? <FanTag tone="neutral">{t.soldOut}</FanTag> : null}
          </span> : null}
          <FanText as="span" role="item" className={styles.name}>{product.name}</FanText>
          {product.price ? <FanText as="span" role="item"><FanNumUnit>{product.price}</FanNumUnit></FanText> : null}
        </span>
      </Link>
    </FanSurface>
  </li>;
}

/** '공식몰 가기'. When the page lists the same store among its brands, the click is the brand's rewarded visit
 * (once a brand a day, the same as the brand screen's link). */
function StoreAction({ slug, storeUrl, locale }: { slug: string; storeUrl: string; locale: AppLocale }) {
  const t = shopCopy(locale);
  const commerce = useCreatorCommerce(slug, locale).data;
  const { click, paidNow } = useBrandClick(slug);
  const brand = commerce?.brands.find(item => item.links.some(link => host(link.url) === host(storeUrl)));
  const link = brand?.links.find(item => host(item.url) === host(storeUrl));
  const offered = Boolean(brand && commerce && !brand.received && !paidNow.includes(brand.slug) && commerce.reward.remaining !== 0);
  const send = () => { if (brand && link) click(brand.slug, link.key); };
  return <div className={styles.storeAction} data-outbound-campaign={slug} data-outbound-placement="content" data-outbound-kind="website">
    <EarnBadgeCorner locale={locale} points={offered && commerce ? commerce.reward.points : undefined}>
      <span className={styles.storeHit} onClickCapture={send} onAuxClickCapture={event => { if (event.button === 1) send(); }}>
        <FanAction variant="primary" external href={storeUrl} ariaLabel={`${t.go}, ${t.newWindow}`} trailingIcon={<ArrowUpRight />}>{t.go}</FanAction>
      </span>
    </EarnBadgeCorner>
  </div>;
}

/** The fan page '상품' tab: the official store's products in the store's own order, each card opening the store's product page. */
export function BrandShopPanel({ slug, name, locale }: { slug: string; name: string; locale: AppLocale }) {
  const { data, error, retry } = useBrandShop(slug);
  const t = shopCopy(locale);
  if (!data) return error ? <FanState inline compact kind="error" title={t.error} actions={<FanAction variant="text" onClick={retry}>{t.retry}</FanAction>} /> : <FanSkeletonRows rows={4} variant="post" />;
  if (!data.storeUrl) return <FanState kind="empty" title={t.empty} />;
  if (!data.products.length) return <FanState kind="empty" title={t.empty} action={{ label: t.go, href: data.storeUrl }} />;
  return <section className={styles.section} aria-label={`${name} ${t.store}`} data-brand-shop={slug} data-outbound-campaign={slug} data-outbound-placement="content" data-outbound-kind="website">
    <div className={styles.head}>
      <FanSectionHeader title={`${name} ${t.store}`} />
      <StoreAction slug={slug} storeUrl={data.storeUrl} locale={locale} />
    </div>
    <ul className={styles.grid}>{data.products.map((product, index) => <ProductCard key={product.id} product={product} index={index} locale={locale} />)}</ul>
    {data.syncedAt ? <FanText as="p" role="meta">{t.basis} {syncedLabel(data.syncedAt)}</FanText> : null}
  </section>;
}

/** The fan page home's one row of the store's first products, below the gallery. Nothing when the page has no store. */
export function BrandShopPreview({ slug, name, locale }: { slug: string; name: string; locale: AppLocale }) {
  const shown = useHasBrandShop(slug);
  const { data } = useBrandShop(slug);
  const t = shopCopy(locale);
  if (!shown || !data?.products.length) return null;
  return <section className={styles.section} aria-label={`${name} ${t.store}`} data-brand-shop-preview={slug} data-outbound-campaign={slug} data-outbound-placement="content" data-outbound-kind="website">
    <FanSectionHeader title={`${name} ${t.store}`} action={{ label: viewAllText(locale), href: `/${slug}?tab=shop&locale=${locale}` }} />
    <ul className={styles.grid}>{data.products.slice(0, PREVIEW).map((product, index) => <ProductCard key={product.id} product={product} index={index} locale={locale} />)}</ul>
  </section>;
}
