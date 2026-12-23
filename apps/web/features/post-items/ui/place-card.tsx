"use client";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import type { MapAppAction, MapPlace } from "@/components/fan-ui/map-app-sheet";
import type { PublicItem } from "../domain/post-items";
import styles from "./post-items.module.css";

/** A place: area, name, address, how to get there and opening hours, the creator's note, then the two ways into a map app. */
export function PlaceCard({ item, locale, onOpenMap }: { item: PublicItem; locale: AppLocale; onOpenMap: (place: MapPlace, action: MapAppAction) => void }) {
  const t = postItemCopy(locale);
  const place: MapPlace = { name: item.name, address: item.address, lat: item.lat, lng: item.lng };
  return <article className={styles.item} data-place-card="" data-figma-node="18:938">
    {item.isAd && <FanTag tone="notice">{t("ad")}</FanTag>}
    {item.region && <FanText role="meta">{item.region}</FanText>}
    <FanText role="item">{item.name}</FanText>
    {item.address && <FanText role="meta">{item.address}</FanText>}
    {(item.accessNote || item.hours) && <FanText role="meta">{[item.accessNote, item.hours].filter(Boolean).join(" · ")}</FanText>}
    {item.comment && <FanText role="body" className={styles.comment}>{item.comment}</FanText>}
    <div className={styles.actions}>
      <FanAction variant="primary" fullWidth onClick={() => onOpenMap(place, "view")}>{t("viewMap")}</FanAction>
      <FanAction variant="neutral" fullWidth onClick={() => onOpenMap(place, "directions")}>{t("directions")}</FanAction>
    </div>
  </article>;
}
