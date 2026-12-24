"use client";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { ChevronLeft, ChevronRight } from "@/components/fan-ui/fan-icons";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import type { MapAppAction, MapPlace } from "@/components/fan-ui/map-app-sheet";
import type { PublicItem } from "../domain/post-items";
import styles from "./post-items.module.css";

/** A place: area, name, address, how to get there and opening hours, the creator's note, then the two ways into a map app. */
export function PlaceCard({ item, locale, onOpenMap, pager }: { item: PublicItem; locale: AppLocale; onOpenMap: (place: MapPlace, action: MapAppAction) => void; pager?: { onPrevious?: () => void; onNext?: () => void } }) {
  const t = postItemCopy(locale);
  const place: MapPlace = { name: item.name, address: item.address, lat: item.lat, lng: item.lng };
  return <article className={styles.item} data-place-card="" data-figma-node="18:938">
    {item.isAd && <FanTag tone="notice">{t("ad")}</FanTag>}
    {(item.region || pager) && <div className={styles.placeHead}>
      {item.region ? <FanText role="meta">{item.region}</FanText> : <span />}
      {pager && <span className={styles.pager}>
        <FanIconButton aria-label={t("prevPlace")} disabled={!pager.onPrevious} onClick={pager.onPrevious}><FanIcon icon={ChevronLeft} size={20} /></FanIconButton>
        <FanIconButton aria-label={t("nextPlace")} disabled={!pager.onNext} onClick={pager.onNext}><FanIcon icon={ChevronRight} size={20} /></FanIconButton>
      </span>}
    </div>}
    <FanText role="item">{item.name}</FanText>
    {item.address && <FanText role="meta">{item.address}</FanText>}
    {(item.accessNote || item.hours) && <FanText role="meta">{[item.accessNote, item.hours].filter(Boolean).join(" · ")}</FanText>}
    {item.comment && <div className={styles.comment}><FanText role="label">{t("note")}</FanText><FanText role="body">{item.comment}</FanText></div>}
    <div className={styles.actions}>
      <FanAction variant="primary" fullWidth onClick={() => onOpenMap(place, "view")}>{t("viewMap")}</FanAction>
      <FanAction variant="neutral" fullWidth onClick={() => onOpenMap(place, "directions")}>{t("directions")}</FanAction>
    </div>
  </article>;
}
