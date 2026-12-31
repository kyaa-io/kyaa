"use client";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { outboundFollowups } from "@/features/analytics/client/record-link-click";
import { useGroupRequest } from "@/features/groups/ui/use-group-resource";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { EarnBadgeCorner } from "@/features/dukjil/ui/earn-badge";
import { AdRewardBadge } from "@/features/home/ui/ad-reward";
import { useAdRewardRelease } from "@/features/home/ui/ad-reward-release";
import { adRewardResultSchema, adRewardTodaySchema, type AdRewardResult, type AdRewardToday } from "@/features/home/domain/ad-reward";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowUpRight, BadgeCheck, Droplet, MapPin, Shirt, Sparkles, Utensils } from "@/components/fan-ui/fan-icons";
import { FanItemRow, FanItemThumb } from "@/components/fan-ui/fan-item-row";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { itemPhotoSrc, type ItemCategory, type PublicItem } from "../domain/post-items";
import { CreatorComment, type PostCreator } from "./creator-comment";
import styles from "./post-items.module.css";

export const categoryIcon = { fashion: Shirt, food: Utensils, beauty: Droplet, place: MapPin } as const satisfies Record<ItemCategory, unknown>;

const thumb = (item: PublicItem, size: 64 | 96) => <FanItemThumb src={itemPhotoSrc(item.imageUrl)} original={item.imageUrl} size={size} fallback={<FanIcon icon={categoryIcon[item.category]} size={24} />} />;

/** Brand (with the ad mark), name and price range beside the photo (Figma ItemCard 2:79). A part without a value is not drawn. */
export function ItemSource({ item, locale, creatorName }: { item: PublicItem; locale: AppLocale; creatorName?: string }) {
  const t = postItemCopy(locale), confirmed = item.verifiedByCreator && creatorName;
  return <span className={styles.sourceMark} data-confirmed={confirmed ? "" : undefined}>
    <FanIcon icon={confirmed ? BadgeCheck : Sparkles} size={16} />
    <FanText role="meta">{confirmed ? t("confirmedBy", creatorName) : t("aiSource")}</FanText>
  </span>;
}

export function ItemFacts({ item, locale, children }: { item: PublicItem; locale: AppLocale; children?: ReactNode }) {
  const t = postItemCopy(locale);
  return <span className={styles.facts}>
    {(item.isAd || item.brand) && <span className={styles.meta}>{item.isAd && <FanTag tone="notice">{t("ad")}</FanTag>}{item.brand && <FanText role="meta">{item.brand}</FanText>}</span>}
    <FanText role="item" className={styles.name}>{item.name}</FanText>
    {item.priceBand && <FanText role="label">{item.priceBand}</FanText>}
    {children}
  </span>;
}

/** One product or dish in the sheet's list (Figma 17:1002). The whole row opens its detail. */
export function ItemRow({ item, locale, onOpen }: { item: PublicItem; locale: AppLocale; onOpen: () => void }) {
  return <FanItemRow thumb={thumb(item, 64)} onClick={onOpen} itemId={item.id}><ItemFacts item={item} locale={locale} /></FanItemRow>;
}

/** The reward for one opened item's shop link. Nothing is marked for a signed-out viewer, or while today's read has no answer.
 * `slot`: the viewer can be paid, so the line under the button is kept for the received badge from the start and the button never moves. */
export type DailyBuyReward = { slot: boolean; mark: (itemId: string) => { kind: "points" | "received"; points: number } | null; track: (itemId: string, event: MouseEvent) => void };

const DAILY_BUY_PATH = "/api/me/dukjil/daily-buy";
type OwnedToday = { ownerKey: string; data: AdRewardToday };
/** What one click's answer says about today: a new payment uses one of the day's chances, unless today's read already counted it; a replay uses none, and the cap leaves none. */
function afterClick(data: AdRewardToday, itemId: string, result: AdRewardResult): AdRewardToday {
  if (result.capped) return { ...data, remaining: 0 };
  if (result.points <= 0) return data;
  if (data.claimed.includes(itemId)) return data;
  return { ...data, claimed: [...data.claimed, itemId], remaining: result.replayed ? data.remaining : Math.max(data.remaining - 1, 0) };
}

/** Lives as long as the open sheet, so stepping between items keeps today's answer. */
export function DailyBuyRewards({ locale, children }: { locale: AppLocale; children: (reward: DailyBuyReward) => ReactNode }) {
  const released = useAdRewardRelease();
  const { request, ready, authenticated, ownerKey } = useGroupRequest();
  const slot = released && ready && authenticated;
  const [today, setToday] = useState<OwnedToday>();
  // Each turn is one read, and starting the next drops the one before: a read older than a click's answer would put the old count back.
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!slot) return;
    let live = true;
    void request(DAILY_BUY_PATH).then(value => {
      const data = adRewardTodaySchema.parse(value);
      if (live) setToday({ ownerKey, data });
    }).catch(() => {});
    return () => { live = false; };
  }, [ownerKey, request, slot, turn]);
  useEffect(() => {
    // Back from the shop's tab: the day may have turned, or another tab may have used the chances.
    const onVisible = () => { if (document.visibilityState === "visible") setTurn(current => current + 1); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  const data = slot && today?.ownerKey === ownerKey ? today.data : null;
  const mark: DailyBuyReward["mark"] = itemId => !data ? null
    : data.claimed.includes(itemId) ? { kind: "received", points: data.points }
      : data.remaining > 0 ? { kind: "points", points: data.points } : null;
  const track: DailyBuyReward["track"] = (itemId, event) => {
    outboundFollowups.set(event.nativeEvent, clickId => {
      void request(DAILY_BUY_PATH, {
        method: "POST", keepalive: true, body: JSON.stringify({ itemId, clickId, locale: toContentLocale(locale) }),
      }).then(value => {
        const result = adRewardResultSchema.safeParse(value);
        if (result.success) setToday(current => current?.ownerKey === ownerKey ? { ownerKey, data: afterClick(current.data, itemId, result.data) } : current);
        // The answer has no count of its own, and a lost answer may still have paid: today's read settles both.
      }).catch(() => {}).finally(() => setTurn(current => current + 1));
    });
  };
  return children({ slot, mark, track });
}

/** One product or dish opened (Figma 17:156): photo and facts, the creator's note, where to buy, and that the price is the seller's. */
export function ItemDetail({ item, locale, creator, reward, showSource = false }: { /** 일상: who read this item from the post (kyaa AI or the creator). */ showSource?: boolean; reward?: DailyBuyReward; item: PublicItem; locale: AppLocale; creator?: PostCreator }) {
  const t = postItemCopy(locale);
  const track = reward && ((event: MouseEvent) => reward.track(item.id, event));
  const mark = item.linkUrl ? reward?.mark(item.id) ?? null : null;
  const action = item.linkUrl && <FanAction variant="primary" fullWidth href={item.linkUrl} external target="_blank" rel="noopener noreferrer" trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{t("buy")}</FanAction>;
  return <article className={styles.item} data-figma-node="17:156">
    <div className={styles.itemTop}>{thumb(item, 96)}<ItemFacts item={item} locale={locale}>{showSource && <ItemSource item={item} locale={locale} creatorName={creator?.name} />}</ItemFacts></div>
    {item.comment && <CreatorComment comment={item.comment} creator={creator} locale={locale} />}
    {action && <div className={styles.buy} data-outbound-campaign={creator?.slug} data-outbound-placement="content" data-outbound-kind="website" onClick={track} onAuxClick={track}>
      {/* The offer sits on the button's corner; the received state is the ad banner's own badge under it. */}
      <EarnBadgeCorner locale={locale} className={styles.buyHost} points={mark?.kind === "points" ? mark.points : undefined}>{action}</EarnBadgeCorner>
      {reward?.slot && <span className={styles.received} data-received-slot="">{mark?.kind === "received" && <AdRewardBadge mark={mark} locale={locale} />}</span>}
    </div>}
    {(item.priceBand || item.linkUrl) && <FanText role="meta" className={styles.priceNote}>{t("priceNote")}</FanText>}
  </article>;
}
