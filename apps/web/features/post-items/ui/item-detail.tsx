"use client";
import type { MouseEvent, ReactNode } from "react";
import { outboundFollowups } from "@/features/analytics/client/record-link-click";
import { useGroupRequest } from "@/features/groups/ui/use-group-resource";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowUpRight, Coffee, MapPin, Shirt, Sparkle } from "@/components/fan-ui/fan-icons";
import { FanItemRow, FanItemThumb } from "@/components/fan-ui/fan-item-row";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { itemPhotoSrc, type ItemCategory, type PublicItem } from "../domain/post-items";
import { CreatorComment, type PostCreator } from "./creator-comment";
import styles from "./post-items.module.css";

export const categoryIcon = { fashion: Shirt, food: Coffee, beauty: Sparkle, place: MapPin } as const satisfies Record<ItemCategory, unknown>;

const thumb = (item: PublicItem, size: 64 | 96) => <FanItemThumb src={itemPhotoSrc(item.imageUrl)} original={item.imageUrl} size={size} fallback={<FanIcon icon={categoryIcon[item.category]} size={24} />} />;

/** Brand (with the ad mark), name and price range beside the photo (Figma ItemCard 2:79). A part without a value is not drawn. */
function ItemFacts({ item, locale }: { item: PublicItem; locale: AppLocale }) {
  const t = postItemCopy(locale);
  return <span className={styles.facts}>
    {(item.isAd || item.brand) && <span className={styles.meta}>{item.isAd && <FanTag tone="notice">{t("ad")}</FanTag>}{item.brand && <FanText role="meta">{item.brand}</FanText>}</span>}
    <FanText role="item" className={styles.name}>{item.name}</FanText>
    {item.priceBand && <FanText role="label">{item.priceBand}</FanText>}
  </span>;
}

/** One product or dish in the sheet's list (Figma 17:1002). The whole row opens its detail. */
export function ItemRow({ item, locale, onOpen }: { item: PublicItem; locale: AppLocale; onOpen: () => void }) {
  return <FanItemRow thumb={thumb(item, 64)} onClick={onOpen} itemId={item.id}><ItemFacts item={item} locale={locale} /></FanItemRow>;
}

function DailyBuy({ itemId, locale, children }: { itemId: string; locale: AppLocale; children: (track: (event: MouseEvent) => void) => ReactNode }) {
  const { request } = useGroupRequest();
  const track = (event: MouseEvent) => {
    outboundFollowups.set(event.nativeEvent, clickId => {
      void request("/api/me/dukjil/daily-buy", {
        method: "POST", keepalive: true, body: JSON.stringify({ itemId, clickId, locale: toContentLocale(locale) }),
      }).catch(() => {});
    });
  };
  return children(track);
}

/** One product or dish opened (Figma 17:156): photo and facts, the creator's note, where to buy, and that the price is the seller's. */
export function ItemDetail({ item, locale, creator, dailyBuy }: { dailyBuy?: boolean; item: PublicItem; locale: AppLocale; creator?: PostCreator }) {
  const t = postItemCopy(locale);
  const buy = (track?: (event: MouseEvent) => void) => item.linkUrl && (
    <div className={styles.buy} data-outbound-campaign={creator?.slug} data-outbound-placement="content" data-outbound-kind="website" onClick={track} onAuxClick={track}>
      <FanAction variant="primary" fullWidth href={item.linkUrl} external target="_blank" rel="noopener noreferrer" trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{t("buy")}</FanAction>
    </div>
  );
  return <article className={styles.item} data-figma-node="17:156">
    <div className={styles.itemTop}>{thumb(item, 96)}<ItemFacts item={item} locale={locale} /></div>
    {item.comment && <CreatorComment comment={item.comment} creator={creator} locale={locale} />}
    {dailyBuy && item.linkUrl ? <DailyBuy itemId={item.id} locale={locale}>{buy}</DailyBuy> : buy()}
    {(item.priceBand || item.linkUrl) && <FanText role="meta" className={styles.priceNote}>{t("priceNote")}</FanText>}
  </article>;
}
