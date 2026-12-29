"use client";

import { useEffect, useRef, useState } from "react";
import type { AppLocale } from "@/i18n/locales";
import { mapAppNames, postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanAction } from "./fan-action";
import { FanIcon } from "./fan-icon";
import { FanSheet } from "./fan-dialog";
import { FanText } from "./fan-text";
import { ArrowUpRight, Check, Copy, MapPin } from "./fan-icons";
import styles from "./map-app-sheet.module.css";

export type MapPlace = Readonly<{ name: string; address?: string | null; /** The area, searched together with the name when there is no address. */ region?: string | null; lat?: number | null; lng?: number | null }>;
export type MapApp = "naver" | "kakao" | "google";
export type MapAppAction = "view" | "directions";

const STORAGE_KEY = "kyaa.map-app";
const isMapApp = (value: unknown): value is MapApp => value === "naver" || value === "kakao" || value === "google";

/** The words a map service searches for: the name with its address, or with its area when the address is not known. */
export const mapPlaceQuery = (place: MapPlace): string => [place.name, place.address || place.region].filter(Boolean).join(" ");

/** The address of the place in each map service. Every address is https, so a phone with the app installed opens the app. */
export function mapAppHref(app: MapApp, action: MapAppAction, place: MapPlace): string {
  const label = place.name, query = mapPlaceQuery(place), coordinates = place.lat != null && place.lng != null ? `${place.lat},${place.lng}` : null;
  const q = encodeURIComponent(query);
  if (app === "naver") return action === "directions" && coordinates ? `https://map.naver.com/p/directions/-/${place.lng},${place.lat},${encodeURIComponent(label)}/-/transit` : `https://map.naver.com/p/search/${q}`;
  if (app === "kakao") return coordinates ? `https://map.kakao.com/link/${action === "directions" ? "to" : "map"}/${encodeURIComponent(label)},${coordinates}` : `https://map.kakao.com/link/search/${q}`;
  return action === "directions" ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coordinates ?? query)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordinates ?? query)}`;
}

/** Korean readers start with Naver and Kakao, every other language with Google; the app the reader chose last goes first. */
export function orderedMapApps(locale: AppLocale, last: string | null): MapApp[] {
  const base: MapApp[] = locale === "ko" ? ["naver", "kakao", "google"] : ["google", "naver", "kakao"];
  return isMapApp(last) ? [last, ...base.filter(app => app !== last)] : base;
}

/** The sheet that asks which map app opens a place: Naver Map, KakaoMap, Google Maps, or the address copied. Shared by every page that shows a place. */
export function MapAppSheet({ open, onOpenChange, place, action, locale }: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void; place: MapPlace; action: MapAppAction; locale: AppLocale }>) {
  const t = postItemCopy(locale);
  const [last, setLast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if (open) { try { setLast(window.localStorage.getItem(STORAGE_KEY)); } catch { setLast(null); } setCopied(false); } }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const remember = (app: MapApp) => { try { window.localStorage.setItem(STORAGE_KEY, app); } catch { /* the choice is only remembered when storage allows */ } };
  const copy = async () => {
    if (!place.address) return;
    try { await navigator.clipboard.writeText(place.address); setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  };
  return <FanSheet open={open} onOpenChange={onOpenChange} title={t("mapTitle")} closeLabel={t("close")}>
    <ul className={styles.list} data-figma-node="25:2602">
      {orderedMapApps(locale, last).map(app => <li key={app}>
        <a className={styles.row} href={mapAppHref(app, action, place)} target="_blank" rel="noopener noreferrer" onClick={() => { remember(app); onOpenChange(false); }} data-map-app={app}>
          <span className={styles.icon} aria-hidden="true"><FanIcon icon={MapPin} size={20} /></span>
          <FanText role="item" className={styles.name}>{locale === "ko" ? mapAppNames[app].ko : mapAppNames[app].other}</FanText>
          <FanIcon icon={ArrowUpRight} size={20} />
        </a>
      </li>)}
    </ul>
    {place.address ? <div className={styles.copy} data-map-app="copy">
      <FanAction variant="neutral" fullWidth onClick={copy} leadingIcon={<FanIcon icon={copied ? Check : Copy} size={16} />}>{copied ? t("copied") : t("copyAddress")}</FanAction>
      <span role="status" className={styles.live}>{copied ? t("copied") : ""}</span>
    </div> : null}
  </FanSheet>;
}
