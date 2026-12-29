"use client";
import Image from "next/image";
import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowUpRight, MapPin } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import { mapAppHref } from "@/components/fan-ui/map-app-sheet";
import { googleMapEmbedSrc } from "@/features/post-items/domain/place-map";
import type { AppLocale } from "@/i18n/locales";
import { kpexCopy, kpexImages, kpexLocale, kpexVenue } from "../copy";
import styles from "./kpex-venue-map.module.css";

/** Figma 51:691 (390) · 51:709 (1440). A stored map picture until the reader asks for the live one, so Google is not contacted before that. */
export function KpexVenueMap({ locale }: { locale: AppLocale }) {
  const t = kpexCopy[kpexLocale(locale)].map;
  const [live, setLive] = useState(false);
  return <div className={styles.venue} data-figma-node="51:691 51:709">
    <div className={styles.frame}>
      {live ? <iframe className={styles.live} src={googleMapEmbedSrc(kpexVenue, locale)} title={t.title} referrerPolicy="no-referrer-when-downgrade" allowFullScreen /> : <>
        <Image className={styles.picture} src={kpexImages.venueMap} alt={t.title} fill sizes="(min-width: 1024px) 342px, 358px" />
        <span className={styles.pin} aria-hidden="true"><FanIcon icon={MapPin} size={24} /></span>
        <FanAction className={styles.show} variant="neutral" size="sm" onClick={() => setLive(true)}>{t.show}</FanAction>
        <span className={styles.credit}><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"><FanText role="meta">© OpenStreetMap</FanText></a></span>
      </>}
    </div>
    <div>
      <FanText as="p" role="item" className={styles.line}>{kpexVenue.name}</FanText>
      <FanText as="p" role="meta" className={styles.line}>{kpexVenue.address}</FanText>
    </div>
    <span className={styles.open} data-outbound-placement="content" data-outbound-kind="website">
      <FanAction variant="text" href={mapAppHref("google", "view", kpexVenue)} external trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{t.open}</FanAction>
    </span>
  </div>;
}
