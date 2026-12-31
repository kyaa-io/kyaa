"use client";
import { useState } from "react";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { ArrowUpRight, ChevronLeft, ChevronRight, Map, Navigation } from "@/components/fan-ui/fan-icons";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { mapAppHref, type MapAppAction, type MapPlace } from "@/components/fan-ui/map-app-sheet";
import type { PublicItem } from "../domain/post-items";
import { CreatorComment, type PostCreator } from "./creator-comment";
import { PlaceMap } from "./place-map";
import { usePlaceLabels } from "./use-place-labels";
import styles from "./post-items.module.css";

/** A place (Figma 18:938): its map, then area, name, address, how to get there and opening hours, the creator's note, and the two ways into a map app. */
export function PlaceCard({ item, items, locale, creator, onOpenMap, pager }: { item: PublicItem; /** All items of the post, for the shown name and area. */ items: readonly PublicItem[]; locale: AppLocale; creator?: PostCreator; onOpenMap: (place: MapPlace, action: MapAppAction) => void; pager?: { onPrevious?: () => void; onNext?: () => void } }) {
  const t = postItemCopy(locale);
  // The place whose map did not open. The card itself stays when the reader goes on to the next place, so the button keeps the focus.
  const [failedId, setFailedId] = useState<string | null>(null);
  const mapFailed = failedId === item.id;
  const { observeElement, label } = usePlaceLabels(items, locale);
  const shown = label(item);
  const place: MapPlace = { name: item.name, address: item.address, region: item.region, lat: item.lat, lng: item.lng };
  return <article ref={observeElement} className={styles.place} data-place-card="" data-figma-node="18:938 54:315">
    {!mapFailed && <PlaceMap key={item.id} place={place} name={shown.name} locale={locale} onFail={() => setFailedId(item.id)} />}
    <div className={styles.placeInfo}>
      {item.isAd && <FanTag tone="notice">{t("ad")}</FanTag>}
      {(shown.region || pager) && <div className={styles.placeHead}>
        {shown.region ? <FanText role="meta">{shown.region}</FanText> : <span />}
        {pager && <span className={styles.pager}>
          <FanIconButton aria-label={t("prevPlace")} disabled={!pager.onPrevious} onClick={pager.onPrevious}><FanIcon icon={ChevronLeft} size={20} /></FanIconButton>
          <FanIconButton aria-label={t("nextPlace")} disabled={!pager.onNext} onClick={pager.onNext}><FanIcon icon={ChevronRight} size={20} /></FanIconButton>
        </span>}
      </div>}
      <FanText role="item">{shown.name}</FanText>
      {item.address && <FanText role="meta" className={styles.address}>{item.address}</FanText>}
      {(item.accessNote || item.hours) && <FanText role="meta">{[item.accessNote, item.hours].filter(Boolean).join(" · ")}</FanText>}
      {mapFailed && <div data-outbound-tracking="off"><FanAction variant="text" className={styles.mapFallback} href={mapAppHref("google", "view", place)} external target="_blank" rel="noopener noreferrer" trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{t("viewGoogle")}</FanAction></div>}
    </div>
    {item.comment && <CreatorComment comment={item.comment} creator={creator} locale={locale} />}
    <div className={styles.actions}>
      <FanAction variant="primary" fullWidth onClick={() => onOpenMap(place, "view")} leadingIcon={<FanIcon icon={Map} size={16} />}>{t("viewMap")}</FanAction>
      <FanAction variant="neutral" fullWidth onClick={() => onOpenMap(place, "directions")} leadingIcon={<FanIcon icon={Navigation} size={16} />}>{t("directions")}</FanAction>
    </div>
  </article>;
}
