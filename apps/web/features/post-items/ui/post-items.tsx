"use client";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { AppLocale } from "@/i18n/locales";
import { toContentLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSheet } from "@/components/fan-ui/fan-dialog";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanPressRow } from "@/components/fan-ui/fan-press-row";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { MapPin, Tag, ArrowUpRight, ChevronLeft, ChevronRight, X } from "@/components/fan-ui/fan-icons";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { FanText } from "@/components/fan-ui/fan-text";
import { MapAppSheet, type MapAppAction, type MapPlace } from "@/components/fan-ui/map-app-sheet";
import { sourcePlatform } from "@/components/notice/source-cover";
import { byDiscoveryOrder, dailyCategoryOrder, itemCategoryOrder, itemSourceHref, publicItemsSchema, type ItemCategory, type PublicItem, type PublicItems } from "../domain/post-items";
import { isSamePost } from "../domain/lead-media";
import type { PostCreator } from "./creator-comment";
import { categoryIcon, DailyBuyRewards, ItemDetail, ItemRow } from "./item-detail";
import { DailyDiscovery } from "./daily-discovery";
import { PlaceCard } from "./place-card";
import { usePlaceLabels } from "./use-place-labels";
import styles from "./post-items.module.css";

export const DETAILS_ID = "post-item-details";
/** Figma v3 nodes of each kind row: "<390 node> <1440 node>" (file s79RelFmx3tDgvQk2vufDu, section 18:721). */
const groupFigmaNode = { fashion: "18:853 18:1245", food: "18:865 18:1257", beauty: "18:874 18:1266", place: "18:885 18:1277" } as const;

/** The items of one official post, read apart from the post. `info` is null for a post with no public item and for a read that fails: such a post stays as it is. `loading` is true only until the first answer. */
export function usePostItemsInfo(slug: string, noticeSlug: string, locale: AppLocale): { info: PublicItems | null; loading: boolean } {
  const resource = useCommunityResource(`/api/celebrities/${slug}/notices/${noticeSlug}/items?locale=${toContentLocale(locale)}&images=1`, value => publicItemsSchema.parse(value));
  const info = resource.state.status === "ready" && resource.state.data.items.length > 0 ? resource.state.data : null;
  return { info, loading: resource.state.status === "loading" };
}

/** "all": every item that is not a place, in one list (the post page opened from 일상). "every": places too (the 일상 list). */
type Group = ItemCategory | "all" | "every";
const noItems: readonly PublicItem[] = [];
type Context = { sheetItems: boolean; openItem: (item: PublicItem) => void; info: PublicItems | null; loading: boolean; locale: AppLocale; hasPhoto: boolean; openGroup: (category: Group | null) => void; /** The open place card, drawn inside the right column instead of a sheet. */ placePanel: { title: ReactNode; card: ReactNode } | null };
const PostItemsContext = createContext<Context | null>(null);
/** The address whose "view original" link is over the cover right now (the video did not open). The page's other link to that post is left out meanwhile, so one screen holds it once. */
const CoverOriginalContext = createContext<{ coverOriginal: string | null; setCoverOriginal: (href: string | null) => void }>({ coverOriginal: null, setCoverOriginal: () => {} });
export const useCoverOriginal = () => useContext(CoverOriginalContext);

const kindKey = { fashion: "fashion", food: "food", beauty: "applied", place: "place" } as const;
const byCategory = (items: readonly PublicItem[]) => itemCategoryOrder.map(category => ({ category, items: items.filter(item => item.category === category) })).filter(group => group.items.length > 0);
/** The short name of a kind: the filter chips and the counts of the 일상 tab. */
export const kindName = (category: ItemCategory, locale: AppLocale) => postItemCopy(locale)(({ place: "kindPlace", fashion: "kindFashion", beauty: "beauty", food: "kindFood" } as const)[category]);
/** "장소 1", "패션 2": each kind the post has and how many, the kind being filtered by first. */
const kindCounts = (items: readonly PublicItem[], locale: AppLocale, first?: ItemCategory | null) => dailyCategoryOrder
  .map(category => ({ category, count: items.filter(item => item.category === category).length })).filter(({ count }) => count > 0)
  .sort((a, b) => Number(b.category === first) - Number(a.category === first))
  .map(kind => ({ ...kind, text: `${kindName(kind.category, locale)} ${kind.count}` }));
export const platformName = (href: string | null, locale: AppLocale) => {
  const platform = href ? sourcePlatform(href) : null;
  return platform === "Instagram" && locale === "ko" ? "인스타그램" : platform === "TikTok" && locale === "ko" ? "틱톡" : platform;
};

/** What a kind's row reads: up to two lines, one item each (Figma 18:847·18:848), and how many more there are. One place adds its area as the second line; one item may wrap. */
function rowTitle(category: ItemCategory, items: readonly PublicItem[], locale: AppLocale): { title: string | string[]; more?: string } {
  const names = items.map(item => category === "place" ? item.name : [item.brand, item.name].filter(Boolean).join(" "));
  if (names.length === 1) return { title: category === "place" && items[0].region ? [names[0], items[0].region] : names[0] };
  return { title: names.slice(0, 2), more: names.length > 2 ? postItemCopy(locale)("more", names.length - 2) : undefined };
}

/** The platform's own mark (16) beside the "view original" label; none for an address that is neither Instagram nor TikTok. */
const platformMark = (href: string) => { const platform = sourcePlatform(href); return platform ? <img src={`/images/guest-home/${platform.toLowerCase()}.svg`} alt="" className={styles.mark} width={16} height={16} /> : undefined; };

export function PostItemsProvider({ dailyBuy = false, info, loading = false, locale, hasPhoto, creator, placeInRail = false, sheetItems = false, children }: { /** The item button opens the sheet of all items (there is no "상세 정보" to scroll to, or the page is its own list). */ dailyBuy?: boolean; sheetItems?: boolean; info: PublicItems | null; loading?: boolean; locale: AppLocale; hasPhoto: boolean; creator?: PostCreator; /** The details are in the right column: a place opens there (Figma 54:199), not in a sheet. */ placeInRail?: boolean; children: ReactNode }) {
  const [group, setGroup] = useState<Group | null>(null);
  const [placeIndex, setPlaceIndex] = useState(0);
  const [itemId, setItemId] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  /** The open place was chosen from the list of every item, so its card leads back there. */
  const [placeFromList, setPlaceFromList] = useState(false);
  const sheetBody = useRef<HTMLDivElement>(null), back = useRef<HTMLButtonElement>(null);
  const [map, setMap] = useState<{ place: MapPlace; action: MapAppAction } | null>(null);
  const [coverOriginal, setCoverOriginal] = useState<string | null>(null);
  const cover = useMemo(() => ({ coverOriginal, setCoverOriginal }), [coverOriginal]);
  const openGroup = useCallback((category: Group | null) => { setPlaceIndex(0); setItemId(null); setReturnTo(null); setPlaceFromList(false); setGroup(category); }, []);
  const t = postItemCopy(locale);
  const groups = info ? byCategory(info.items) : [];
  const openGroupItems = group === "every" ? dailyCategoryOrder.flatMap(category => info?.items.filter(item => item.category === category) ?? []) : group === "all" ? byDiscoveryOrder(info?.items ?? []).filter(item => item.category !== "place") : groups.find(entry => entry.category === group)?.items ?? [];
  const groupTitle = group === "every" ? kindCounts(openGroupItems, locale).map(kind => kind.text).join(" · ") : group === "all" ? t("items", openGroupItems.length) : group ? t(group) : "";
  const shownPlace = Math.min(placeIndex, Math.max(openGroupItems.length - 1, 0));
  const openMap = (place: MapPlace, action: MapAppAction) => { if (!placeInRail) setGroup(null); setMap({ place, action }); };
  const place = group === "place" ? openGroupItems[shownPlace] : undefined, several = openGroupItems.length > 1;
  const opened = group && group !== "place" ? openGroupItems.find(item => item.id === itemId) : undefined;
  // The open item among the post's items (places have their own card and pager), in the order the post lists them.
  const siblings = opened && sheetItems ? (group === "every" ? openGroupItems : byDiscoveryOrder(info?.items ?? [])).filter(item => item.category !== "place") : [];
  const at = opened ? siblings.findIndex(item => item.id === opened.id) : -1;
  const step = (offset: number) => { const next = siblings[at + offset]; if (next) { if (group !== "all" && group !== "every") setGroup("all"); setItemId(next.id); } };
  // ←→ step between items wherever the focus is inside the open sheet, the header's back button included.
  const stepRef = useRef(step);
  useEffect(() => { stepRef.current = step; });
  const stepping = siblings.length > 1;
  useEffect(() => {
    if (!stepping) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      stepRef.current(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stepping]);
  // The row and the back button replace each other inside one dialog; focus follows. Stepping between items leaves the focus where it is.
  const detailOpen = Boolean(itemId);
  useEffect(() => { if (detailOpen || placeFromList) back.current?.focus(); }, [detailOpen, placeFromList]);
  useEffect(() => { if (returnTo) sheetBody.current?.querySelector<HTMLElement>(`[data-item-id="${returnTo}"]`)?.focus(); }, [returnTo]);
  const closeItem = () => { if (place) openGroup("every"); setReturnTo(place ? place.id : itemId); setItemId(null); };
  const placeTitle = <>{t("place")}{several && <> <FanText role="meta" className={styles.placeCount}>{shownPlace + 1}/{openGroupItems.length}</FanText></>}</>;
  const placeCard = place && <PlaceCard item={place} items={info!.items} locale={locale} creator={creator} onOpenMap={openMap}
    pager={several ? { onPrevious: shownPlace > 0 ? () => setPlaceIndex(shownPlace - 1) : undefined, onNext: shownPlace < openGroupItems.length - 1 ? () => setPlaceIndex(shownPlace + 1) : undefined } : undefined} />;
  const openItem = (item: PublicItem) => { if (item.category === "place") { openGroup("place"); setPlaceIndex(Math.max((groups.find(entry => entry.category === "place")?.items ?? []).findIndex(entry => entry.id === item.id), 0)); } else { openGroup("all"); setItemId(item.id); } };
  const value: Context | null = info || loading ? { sheetItems, openItem, info, loading, locale, hasPhoto, openGroup, placePanel: placeInRail && placeCard ? { title: placeTitle, card: placeCard } : null } : null;
  return <PostItemsContext.Provider value={value}><CoverOriginalContext.Provider value={cover}>
    {children}
    {info && <>
      <FanSheet open={group !== null && openGroupItems.length > 0 && !(placeInRail && group === "place")} onOpenChange={open => { if (!open) setGroup(null); }} title={(group === "place" ? placeFromList : opened)
        ? <span className={styles.backTitle}><FanIconButton ref={back} aria-label={t("backToList")} onClick={closeItem}><FanIcon icon={ChevronLeft} size={20} /></FanIconButton>{group === "place" ? placeTitle : sheetItems ? t("item") : groupTitle}</span>
        : group === "place" ? placeTitle : groupTitle} closeLabel={t("close")} side={sheetItems ? "bottom" : "auto"}>
        {placeCard
          ? <div data-figma-node="18:1044">{placeCard}</div>
          : <div ref={sheetBody}>{opened
            ? <>
              {sheetItems && <div className={styles.itemBar}>
                <FanText role="label">{t(kindKey[opened.category])}</FanText>
                {siblings.length > 1 && <span className={styles.stepper}>
                  <FanIconButton aria-label={t("prevItem")} aria-disabled={at === 0} onClick={() => step(-1)}><FanIcon icon={ChevronLeft} size={20} /></FanIconButton>
                  <FanText role="label" aria-live="polite">{at + 1}/{siblings.length}</FanText>
                  <FanIconButton aria-label={t("nextItem")} aria-disabled={at === siblings.length - 1} onClick={() => step(1)}><FanIcon icon={ChevronRight} size={20} /></FanIconButton>
                </span>}
              </div>}
              {dailyBuy
                ? <DailyBuyRewards locale={locale}>{reward => <ItemDetail key={opened.id} item={opened} locale={locale} creator={creator} showSource reward={reward} />}</DailyBuyRewards>
                : <ItemDetail key={opened.id} item={opened} locale={locale} creator={creator} showSource={sheetItems} />}
            </>
            : <SheetRows items={openGroupItems} locale={locale} onOpen={item => { if (item.category === "place") { openItem(item); setPlaceFromList(true); } else { setReturnTo(null); setItemId(item.id); } }} />}</div>}
      </FanSheet>
      {map && <MapAppSheet open onOpenChange={open => { if (!open) setMap(null); }} place={map.place} action={map.action} locale={locale} />}
    </>}
  </CoverOriginalContext.Provider></PostItemsContext.Provider>;
}
const usePostItems = () => useContext(PostItemsContext);

function SheetRows({ items, locale, onOpen }: { items: readonly PublicItem[]; locale: AppLocale; onOpen: (item: PublicItem) => void }) {
  const { observeElement, label } = usePlaceLabels(items, locale);
  return <ul ref={observeElement} className={styles.sheetList} data-figma-node="17:1001">{items.map(item => <li key={item.id} data-row=""><ItemRow item={label(item)} locale={locale} onOpen={() => onOpen(item)} /></li>)}</ul>;
}

/** Over a photo of the 일상 list: how many of each kind the post has. As many kinds as fit the card; the rest are one "+N". */
export function PostItemsCounts({ first }: { first?: ItemCategory | null }) {
  const context = usePostItems();
  const box = useRef<HTMLSpanElement>(null), line = useRef<HTMLSpanElement>(null);
  const kinds = kindCounts(context?.info?.items ?? noItems, context?.locale ?? "ko", first);
  const [shown, setShown] = useState(kinds.length);
  // 0: even one kind and the rest are too wide with the icon, so the icon goes and the words stay whole.
  const fit = Math.min(shown, kinds.length), names = Math.max(fit, 1);
  useLayoutEffect(() => { if (line.current && fit > 0 && line.current.scrollWidth > line.current.clientWidth) setShown(fit - 1); }, [fit]);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    // A wider or narrower card measures again from every kind.
    const observer = new ResizeObserver(() => setShown(kinds.length));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [kinds.length]);
  if (!context?.info || !kinds[0]) return null;
  const onlyPlaces = kinds.length === 1 && kinds[0].category === "place";
  const rest = kinds.slice(names).reduce((sum, kind) => sum + kind.count, 0);
  return <span ref={box} className={styles.counts} data-post-items-counts="">
    <FanAction variant="neutral" size="sm" ariaLabel={kinds.map(kind => kind.text).join(" · ")} onClick={() => context.openGroup(onlyPlaces ? "place" : "every")} leadingIcon={fit > 0 && <FanIcon icon={onlyPlaces ? MapPin : Tag} size={16} />}>
      <span ref={line} className={styles.countsLine}>{kinds.slice(0, names).map(kind => kind.text).join(" · ")}{rest > 0 && ` ${postItemCopy(context.locale)("more", rest)}`}</span>
    </FanAction>
  </span>;
}

/** Over the first photo, bottom left: the item count excluding places, and the first place. Nothing is drawn when the post has no public item.
 * `lead`: drawn over the post's lead picture in the media column (a photo or a video cover), whatever the body holds. */
export function PostItemsPhotoOverlay({ lead = false }: { lead?: boolean } = {}) {
  const context = usePostItems();
  const { observeElement, label } = usePlaceLabels(context?.info?.items ?? noItems, context?.locale ?? "ko");
  if (!context?.info || !(lead || context.hasPhoto)) return null;
  const { info, locale, openGroup, sheetItems } = context, t = postItemCopy(locale);
  const places = info.items.filter(item => item.category === "place").map(label);
  const [place] = places;
  const itemCount = info.items.length - places.length;
  const morePlaces = places.length > 1 ? t("morePlaces", places.length - 1) : null;
  const scrollToDetails = () => {
    openGroup(null);
    const target = document.getElementById(DETAILS_ID);
    target?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    target?.focus({ preventScroll: true });
  };
  return <span ref={observeElement} className={styles.overlay} data-post-items-overlay="" data-figma-node="18:823 18:1215">
    {itemCount > 0 && <span className={styles.itemsMark} data-figma-node="118:288 118:1058"><FanAction variant="neutral" size="sm" onClick={sheetItems ? () => openGroup("all") : scrollToDetails} aria-controls={sheetItems ? undefined : DETAILS_ID} leadingIcon={<FanIcon icon={Tag} size={16} />}>{t("items", itemCount)}</FanAction></span>}
    {place && <FanAction variant="neutral" size="sm" className={styles.placePill} onClick={() => openGroup("place")} leadingIcon={<FanIcon icon={MapPin} size={16} />}><span className={styles.placeLabel}>
        <span className={styles.placeName}>{morePlaces ? place.name : [place.name, place.region].filter(Boolean).join(" · ")}</span>
        {morePlaces && <>{" "}<span className={styles.placeMore}>{morePlaces}</span></>}
      </span></FanAction>}
  </span>;
}

/** The first image of a post. The frame only takes part in layout when the overlay is drawn, so a post without items is laid out as before. */
export function PostItemsImageFrame({ children }: { children: ReactNode }) {
  const context = usePostItems();
  const active = Boolean(context?.hasPhoto && context.info);
  return <span className={styles.frame} data-post-items-frame="" data-active={active ? "" : undefined}>{children}<PostItemsPhotoOverlay /></span>;
}

function OriginalAction({ href, locale }: { href: string; locale: AppLocale }) {
  return <FanAction variant="text" href={href} external target="_blank" rel="noopener noreferrer" leadingIcon={platformMark(href)} trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{postItemCopy(locale)("original", platformName(href, locale) ?? "")}</FanAction>;
}

/** The post opened from 일상: the way to the original sits right under the picture or video. */
export function PostOriginalLink({ sourceHref, locale }: { sourceHref: string | null; locale: AppLocale }) {
  const { coverOriginal } = useCoverOriginal();
  if (!sourceHref || !sourcePlatform(sourceHref) || (coverOriginal && isSamePost(sourceHref, coverOriginal))) return null;
  return <div className={styles.mediaOriginal} data-figma-node="118:882"><OriginalAction href={sourceHref} locale={locale} /></div>;
}

/** "일상 속 발견" on the post opened from 일상. A post without a public item draws nothing. */
export function PostItemsDiscovery({ creatorName, action }: { creatorName: string; /** Beside the heading; on its own under a post with no item. */ action?: ReactNode }) {
  const context = usePostItems();
  const { observeElement, label } = usePlaceLabels(context?.info?.items ?? noItems, context?.locale ?? "ko");
  if (!context) return action ?? null;
  const { info, locale, openItem } = context;
  return <DailyDiscovery ref={observeElement} action={action} info={info && { ...info, items: info.items.map(label) }} locale={locale} creatorName={creatorName} onOpen={item => openItem(info!.items.find(entry => entry.id === item.id)!)} />;
}

/** The "상세 정보" list under the post text: one row per kind, then the edit date and the button to the original post. */
export function PostItemsSection({ sourceHref, placement = "body" }: { sourceHref: string | null; placement?: "body" | "rail" }) {
  const context = usePostItems(), { coverOriginal } = useCoverOriginal();
  const placeOpen = placement === "rail" && Boolean(context?.placePanel), panel = useRef<HTMLElement>(null);
  useEffect(() => { if (placeOpen) panel.current?.focus(); }, [placeOpen]);
  const { observeElement, label } = usePlaceLabels(context?.info?.items ?? noItems, context?.locale ?? "ko");
  if (!context) return null;
  const { info, locale, openGroup } = context, t = postItemCopy(locale);
  // In the right column the list is the one card of the column (FanSurface); under the text it is a bare section with a rule above.
  const Frame = placement === "rail" ? FanSurface : "section", frame = placement === "rail" ? styles.railCard : styles.section;
  // While the first read is out: the title and two grey rows hold the place, so the text does not move when the list arrives.
  if (!info) return <Frame className={frame} aria-labelledby={`${DETAILS_ID}-title`} aria-busy="true" data-post-items-loading="" data-figma-node="28:1904 30:2478">
    <FanSkeletonStatus locale={locale} />
    <div className={styles.head}><FanHeading as="h2" id={`${DETAILS_ID}-title`}>{t("details")}</FanHeading></div>
    <div className={styles.skeletonRows} aria-hidden="true">{[0, 1].map(row => <div key={row} className={styles.skeletonRow}><FanSkeleton shape="circle" width={20} height={20} /><div className={styles.skeletonText}><FanSkeleton width={48} height={13} /><FanSkeleton width="72%" height={16} /></div></div>)}</div>
  </Frame>;
  const href = itemSourceHref(info) ?? sourceHref, platform = platformName(href, locale);
  const editedAt = info.editedAt ? new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(info.editedAt)) : null;
  if (placeOpen && context.placePanel) {
    // The row that opened the card is drawn again when it closes; the reader goes back to it.
    const close = () => { openGroup(null); requestAnimationFrame(() => document.querySelector<HTMLElement>(`#${DETAILS_ID} [data-category="place"] button`)?.focus()); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    return <section ref={panel} id={DETAILS_ID} tabIndex={-1} className={styles.panelHost} aria-labelledby={`${DETAILS_ID}-title`} data-post-items="" data-place-panel="" onKeyDown={onKeyDown}><FanSurface as="div" className={styles.panel} data-figma-node="54:251">
      <div className={styles.panelHead}><FanHeading as="h2" id={`${DETAILS_ID}-title`}>{context.placePanel.title}</FanHeading>
        <FanIconButton aria-label={t("close")} onClick={close}><FanIcon icon={X} size={20} /></FanIconButton></div>
      {context.placePanel.card}
    </FanSurface></section>;
  }
  return <Frame id={DETAILS_ID} tabIndex={-1} className={frame} aria-labelledby={`${DETAILS_ID}-title`} data-post-items="" data-figma-node={placement === "rail" ? "18:1232 18:1233" : "18:841 18:1233"}>
    <div className={styles.head} data-figma-node="18:844 18:1236">
      <FanHeading as="h2" id={`${DETAILS_ID}-title`}>{t("details")}</FanHeading>
      {editedAt && <FanText role="meta" className={styles.edited}>{t(info.editedByKind === "creator" ? "editedCreator" : "editedKyaa", editedAt)}</FanText>}
    </div>
    <ul ref={observeElement} className={styles.groups}>
      {byCategory(info.items.map(label)).map(({ category, items }) => <li key={category} data-row="" data-category={category} data-figma-node={groupFigmaNode[category]}>
        <FanPressRow icon={<FanIcon icon={categoryIcon[category]} size={20} />} label={t(category)} {...rowTitle(category, items, locale)} inPlace={placement === "rail" && category === "place"} onClick={() => openGroup(category)} />
      </li>)}
    </ul>
    {/* Figma 18:895·18:1287: a centred text link under the last rule — platform mark, label, out arrow — not a bordered button. */}
    {href && platform && !(coverOriginal && isSamePost(href, coverOriginal)) && <div className={styles.original} data-figma-node="18:895 18:1287"><OriginalAction href={href} locale={locale} /></div>}
  </Frame>;
}
