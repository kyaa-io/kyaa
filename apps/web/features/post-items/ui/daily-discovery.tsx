"use client";
import { forwardRef, type ReactNode } from "react";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowRight, BadgeCheck, Sparkles, Ticket } from "@/components/fan-ui/fan-icons";
import { FanItemRow, FanItemThumb } from "@/components/fan-ui/fan-item-row";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanText } from "@/components/fan-ui/fan-text";
import { discoveryOrder, itemPhotoSrc, type ItemCategory, type PublicItem, type PublicItems } from "../domain/post-items";
import { categoryIcon as icons, ItemFacts, ItemSource } from "./item-detail";
import styles from "./daily-discovery.module.css";

const names = { place: "place", food: "food", beauty: "applied", fashion: "fashion" } as const;
/** No item carries an experience yet; its tile stays empty. */
const tiles = [...discoveryOrder, "experience"] as const;
const ID = "post-item-details";

/** Figma 118:801: five tiles that count what the post shows, then the kinds that have something, then where the facts came from. */
export const DailyDiscovery = forwardRef<HTMLElement, { info: PublicItems | null; locale: AppLocale; creatorName: string; onOpen: (item: PublicItem) => void; action?: ReactNode }>(function DailyDiscovery({ info, locale, creatorName, onOpen, action }, ref) {
  const t = postItemCopy(locale);
  const title = <FanHeading as="h2" id={`${ID}-title`}>{t("discovery")}</FanHeading>;
  if (!info) return <section className={styles.section} aria-labelledby={`${ID}-title`} aria-busy="true" data-post-items-loading="">
    <FanSkeletonStatus locale={locale} />
    {title}
    <div className={styles.tiles} aria-hidden="true">{tiles.map(tile => <FanSkeleton key={tile} shape="block" height={84} />)}</div>
  </section>;
  const groups = discoveryOrder.map(category => ({ category, items: info.items.filter(item => item.category === category) }));
  const count = (tile: (typeof tiles)[number]) => groups.find(group => group.category === tile)?.items.length ?? 0;
  const confirmed = info.items.some(item => item.verifiedByCreator), analysed = info.items.some(item => !item.verifiedByCreator);
  const editedAt = info.editedAt ? new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(info.editedAt)) : null;
  return <section ref={ref} id={ID} tabIndex={-1} className={styles.section} aria-labelledby={`${ID}-title`} data-post-items="" data-figma-node="118:801 118:1064">
    <div className={styles.head}>{title}{action}</div>
    <ul className={styles.tiles}>{tiles.map(tile => {
      const found = count(tile), name = t(tile === "experience" ? "experienced" : names[tile]);
      return <li key={tile} data-row="" data-figma-node="118:324 118:1067" className={styles.tile} data-tile={tile} data-found={found > 0 ? "" : undefined} aria-label={`${name} ${found || t("none")}`}>
        <FanIcon icon={tile === "experience" ? Ticket : icons[tile]} size={20} />
        <FanText role={found ? "label" : "meta"} aria-hidden="true">{name}</FanText>
        <FanText role={found ? "label" : "meta"} aria-hidden="true">{found || "—"}</FanText>
      </li>;
    })}</ul>
    {groups.filter(group => group.items.length > 0).map(({ category, items }) => <div key={category} className={styles.group} data-category={category}>
      <FanText as="h3" role="label" className={styles.groupTitle}>{t(names[category])}</FanText>
      <ul>{items.map(item => <li key={item.id} data-row="" data-figma-node="118:358 118:1101">
        <FanItemRow chevron={false} itemId={item.id} onClick={() => onOpen(item)} thumb={<FanItemThumb src={itemPhotoSrc(item.imageUrl)} original={item.imageUrl} size={64} fallback={<FanIcon icon={icons[category]} size={20} />} />}>
          <ItemFacts item={item} locale={locale}>
            <span className={styles.sourceLine}>
              <ItemSource item={item} locale={locale} creatorName={creatorName} />
              <span className={styles.more}><FanText role="label">{t(category === "place" ? "placeInfoLink" : "productInfo")}</FanText><FanIcon icon={ArrowRight} size={16} /></span>
            </span>
          </ItemFacts>
        </FanItemRow>
      </li>)}</ul>
    </div>)}
    <div className={styles.footer}>
      <span className={styles.footerSources}>
        {analysed && <span className={styles.ai}><FanIcon icon={Sparkles} size={16} /><FanText role="meta">KYAA AI</FanText></span>}
        {analysed && confirmed && <FanText role="meta" aria-hidden="true">+</FanText>}
        {confirmed && <span className={styles.confirmed}><FanIcon icon={BadgeCheck} size={16} /><FanText role="meta">{t("confirmedBy", creatorName)}</FanText></span>}
      </span>
      {editedAt && <FanText role="meta">{t("edited", editedAt)}</FanText>}
    </div>
  </section>;
});
