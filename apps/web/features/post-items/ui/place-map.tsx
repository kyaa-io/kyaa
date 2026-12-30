"use client";
import { useEffect, useRef, useState } from "react";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { FanAction } from "@/components/fan-ui/fan-action";
import { mapAppHref, type MapPlace } from "@/components/fan-ui/map-app-sheet";
import { googleMapEmbedSrc } from "../domain/place-map";
import styles from "./post-items.module.css";

const TICK_MS = 250;
/** Google's page opens its own inner frame about 0.3s after it loads. A blocked or failed page never does. */
const TICKS_AFTER_LOAD = 16, TICKS_IN_ALL = 48;

/** The Google map of one place (Figma 15:129, 168 high): a picture of where it is. The whole map is one link to the place on Google Maps, so a finger
 * that scrolls the sheet never moves the map. `onFail` is called when the map did not open; the card then shows a text link in its stead. */
export function PlaceMap({ place, name, locale, onFail }: { place: MapPlace; /** The name in the reader's language. */ name: string; locale: AppLocale; onFail: () => void }) {
  const t = postItemCopy(locale);
  const frame = useRef<HTMLIFrameElement>(null), loaded = useRef(false), fail = useRef(onFail);
  const [ready, setReady] = useState(false);
  useEffect(() => { fail.current = onFail; }, [onFail]);
  useEffect(() => {
    let ticks = 0, afterLoad = 0;
    const timer = setInterval(() => {
      ticks += 1;
      if (loaded.current) afterLoad += 1;
      // The number of inner frames is the one thing a page may read about a frame of another site.
      if ((frame.current?.contentWindow?.length ?? 0) > 0) { clearInterval(timer); setReady(true); }
      else if (afterLoad >= TICKS_AFTER_LOAD || ticks >= TICKS_IN_ALL) { clearInterval(timer); fail.current(); }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return <div className={styles.map} data-outbound-tracking="off" data-place-map={ready ? "ready" : "loading"} data-figma-node="I18:938;15:129 I54:315;15:129">
    <iframe ref={frame} className={styles.mapFrame} src={googleMapEmbedSrc(place, locale)} title={name} loading="lazy" tabIndex={-1} aria-hidden="true" onLoad={() => { loaded.current = true; }} />
    <FanAction variant="text" className={styles.mapLink} href={mapAppHref("google", "view", place)} external target="_blank" rel="noopener noreferrer" ariaLabel={`${t("viewGoogle")}, ${name}`} />
  </div>;
}
