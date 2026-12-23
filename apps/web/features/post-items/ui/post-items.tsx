"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { AppLocale } from "@/i18n/locales";
import { toContentLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSheet } from "@/components/fan-ui/fan-dialog";
import { FanPressRow } from "@/components/fan-ui/fan-press-row";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Gem, MapPin, Shirt, Utensils, ArrowUpRight } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import { MapAppSheet, type MapAppAction, type MapPlace } from "@/components/fan-ui/map-app-sheet";
import { sourcePlatform } from "@/components/notice/source-cover";
import { itemCategoryOrder, itemSourceHref, publicItemsSchema, type ItemCategory, type PublicItem, type PublicItems } from "../domain/post-items";
import { ItemDetail } from "./item-detail";
import { PlaceCard } from "./place-card";
import styles from "./post-items.module.css";

const categoryIcon = { fashion: Shirt, food: Utensils, beauty: Gem, place: MapPin } as const;
const DETAILS_ID = "post-item-details";

/** The items of one official post, read apart from the post. A post with no public item (or a read that fails) stays as it is. */
export function usePostItemsInfo(slug: string, noticeSlug: string, locale: AppLocale): PublicItems | null {
  const resource = useCommunityResource(`/api/celebrities/${slug}/notices/${noticeSlug}/items?locale=${toContentLocale(locale)}`, value => publicItemsSchema.parse(value));
  return resource.state.status === "ready" && resource.state.data.items.length > 0 ? resource.state.data : null;
}

type Context = { info: PublicItems; locale: AppLocale; hasPhoto: boolean; openGroup: (category: ItemCategory) => void };
const PostItemsContext = createContext<Context | null>(null);

const byCategory = (items: readonly PublicItem[]) => itemCategoryOrder.map(category => ({ category, items: items.filter(item => item.category === category) })).filter(group => group.items.length > 0);
const platformName = (href: string | null, locale: AppLocale) => {
  const platform = href ? sourcePlatform(href) : null;
  return platform === "Instagram" && locale === "ko" ? "인스타그램" : platform === "TikTok" && locale === "ko" ? "틱톡" : platform;
};

export function PostItemsProvider({ info, locale, hasPhoto, children }: { info: PublicItems | null; locale: AppLocale; hasPhoto: boolean; children: ReactNode }) {
  const [group, setGroup] = useState<ItemCategory | null>(null);
  const [map, setMap] = useState<{ place: MapPlace; action: MapAppAction } | null>(null);
  const openGroup = useCallback((category: ItemCategory) => setGroup(category), []);
  const value = useMemo(() => info ? { info, locale, hasPhoto, openGroup } : null, [info, locale, hasPhoto, openGroup]);
  const t = postItemCopy(locale);
  const groups = info ? byCategory(info.items) : [];
  const openGroupItems = groups.find(entry => entry.category === group)?.items ?? [];
  const openMap = (place: MapPlace, action: MapAppAction) => { setGroup(null); setMap({ place, action }); };
  return <PostItemsContext.Provider value={value}>
    {children}
    {info && <>
      <FanSheet open={group !== null && openGroupItems.length > 0} onOpenChange={open => { if (!open) setGroup(null); }} title={group ? t(group) : ""} closeLabel={t("close")}>
        {group === "place"
          ? <ul className={styles.sheetList}>{openGroupItems.map(item => <li key={item.id} data-row=""><PlaceCard item={item} locale={locale} onOpenMap={openMap} /></li>)}</ul>
          : <ul className={styles.sheetList}>{openGroupItems.map(item => <li key={item.id} data-row=""><ItemDetail item={item} locale={locale} /></li>)}</ul>}
      </FanSheet>
      {map && <MapAppSheet open onOpenChange={open => { if (!open) setMap(null); }} place={map.place} action={map.action} locale={locale} />}
    </>}
  </PostItemsContext.Provider>;
}
const usePostItems = () => useContext(PostItemsContext);

/** Over the first photo, bottom left: how many items the post has, and the first place. Nothing is drawn when the post has no public item. */
export function PostItemsPhotoOverlay() {
  const context = usePostItems();
  if (!context?.hasPhoto) return null;
  const { info, locale, openGroup } = context, t = postItemCopy(locale);
  const place = info.items.find(item => item.category === "place");
  const scrollToDetails = () => {
    const target = document.getElementById(DETAILS_ID);
    target?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    target?.focus({ preventScroll: true });
  };
  return <span className={styles.overlay} data-post-items-overlay="">
    <FanAction variant="neutral" size="sm" onClick={scrollToDetails} aria-controls={DETAILS_ID}>{t("items", info.items.length)}</FanAction>
    {place && <FanAction variant="neutral" size="sm" onClick={() => openGroup("place")} leadingIcon={<FanIcon icon={MapPin} size={16} />}>{[place.name, place.region].filter(Boolean).join(" · ")}</FanAction>}
  </span>;
}

/** The first image of a post. The frame only takes part in layout when the overlay is drawn, so a post without items is laid out as before. */
export function PostItemsImageFrame({ children }: { children: ReactNode }) {
  const active = Boolean(usePostItems()?.hasPhoto);
  return <span className={styles.frame} data-post-items-frame="" data-active={active ? "" : undefined}>{children}<PostItemsPhotoOverlay /></span>;
}

/** The "상세 정보" list under the post text: one row per kind, then the edit date and the button to the original post. */
export function PostItemsSection({ sourceHref }: { sourceHref: string | null }) {
  const context = usePostItems();
  if (!context) return null;
  const { info, locale, openGroup } = context, t = postItemCopy(locale);
  const href = itemSourceHref(info) ?? sourceHref, platform = platformName(href, locale);
  const editedAt = info.editedAt ? new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(info.editedAt)) : null;
  return <section id={DETAILS_ID} tabIndex={-1} className={styles.section} aria-labelledby={`${DETAILS_ID}-title`} data-post-items="">
    <div className={styles.head}>
      <FanHeading as="h2" id={`${DETAILS_ID}-title`}>{t("details")}</FanHeading>
      {editedAt && <FanText role="meta" className={styles.edited}>{t(info.editedByKind === "creator" ? "editedCreator" : "editedKyaa", editedAt)}</FanText>}
    </div>
    <ul className={styles.groups}>
      {byCategory(info.items).map(({ category, items }) => <li key={category} data-row="">
        <FanPressRow icon={<FanIcon icon={categoryIcon[category]} size={20} />} label={t(category)} title={items.map(item => [item.brand, item.name].filter(Boolean).join(" ")).join(", ")} onClick={() => openGroup(category)} />
      </li>)}
    </ul>
    {href && platform && <div className={styles.original}><FanAction variant="neutral" fullWidth href={href} external target="_blank" rel="noopener noreferrer" trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{t("original", platform)}</FanAction></div>}
  </section>;
}
