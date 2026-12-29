"use client";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowUpRight } from "@/components/fan-ui/fan-icons";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import type { PublicItem } from "../domain/post-items";
import { CreatorComment, type PostCreator } from "./creator-comment";
import styles from "./post-items.module.css";

/** One product or dish in the sheet: brand, name, price range, the creator's note, and the main action, where to buy. */
export function ItemDetail({ item, locale, creator }: { item: PublicItem; locale: AppLocale; creator?: PostCreator }) {
  const t = postItemCopy(locale);
  return <article className={styles.item}>
    {item.isAd && <FanTag tone="notice">{t("ad")}</FanTag>}
    {item.brand && <FanText role="meta">{item.brand}</FanText>}
    <FanText role="item">{item.name}</FanText>
    {item.priceBand && <FanText role="meta">{item.priceBand}</FanText>}
    {item.comment && <CreatorComment comment={item.comment} creator={creator} locale={locale} />}
    {item.linkUrl && <div className={styles.actions}><FanAction variant="primary" fullWidth href={item.linkUrl} external target="_blank" rel="noopener noreferrer" trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{t("buy")}</FanAction></div>}
  </article>;
}
