"use client";

import { toContentLocale } from "@/i18n/locales";
import type { AppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/features__live__ui__elina-mission-entry";
import { additionalLocales, mongolianOrEnglish } from "@/i18n/messages";
import Image from "next/image";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { useEffect, useId, useState } from "react";
import type { ContentLocale } from "@/server/content/content-domain";
import { elinaLiveSlug } from "../domain/elina-event";
import { liveEventResponseSchema } from "../domain/live-event";
import styles from "./elina-mission-entry.module.css";

const ELINA_SLUG = "elina";
const ARTWORKS = [
  "https://kyaa.io/public-assets/cms-assets/public-image-assets/a38bb88324437e505d910db35f94331cf67725fdb849871c60e8e0d1ce7e6b14.webp",
  "https://kyaa.io/public-assets/cms-assets/public-image-assets/9d1c78f0f777e0d34f304d4aae973115c11832ef00804148072440e44e4a9925.webp",
  "https://kyaa.io/public-assets/cms-assets/public-image-assets/5fca43c55e3aa002782e63aa3cd0135c484c55c4f49d2a88c01ef5c91ee0d382.webp",
] as const;

const copy = {
  ko: {
    eyebrow: "지금 참여할 덕질",
    title: "엘리나와 뱅크시 한 작품",
    
    count: "투표 1개 · 퀴즈 1개",
    action: "덕질 시작하기",
    
  },
  get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
    eyebrow: localizedMessages.m5267357f1419[translationLocale],
    title: localizedMessages.m111c5c262aee[translationLocale],
    
    count: localizedMessages.m8e242988ecf7[translationLocale],
    action: localizedMessages.m62844ba86ce4[translationLocale],
    
  })); },
  en: {
    eyebrow: "MISSIONS OPEN NOW",
    title: "Elina and Banksy, one artwork",
    
    count: "1 vote · 1 quiz",
    action: "Start missions",
    
  },

  ...additionalLocales((translationLocale) => ({
    eyebrow: localizedMessages.m5267357f1419[translationLocale],
    title: localizedMessages.m111c5c262aee[translationLocale],
    
    count: localizedMessages.m8e242988ecf7[translationLocale],
    action: localizedMessages.m62844ba86ce4[translationLocale],
    
  }))
} as const;

export function ElinaMissionEntry({ celebritySlug, locale }: { celebritySlug: string; locale: AppLocale }) {
  const titleId = useId();
  const visibilityKey = `${celebritySlug}:${locale}`;
  const [visibleFor, setVisibleFor] = useState<string | null>(null);

  useEffect(() => {
    setVisibleFor(null);
    if (celebritySlug !== ELINA_SLUG) return;

    const controller = new AbortController();
    void (async () => {
      const response = await fetch(`/api/live-events/${elinaLiveSlug}?locale=${toContentLocale(locale)}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return;
      const body = liveEventResponseSchema.parse(await response.json());
      const isElinaMissionLive = body.live.slug === elinaLiveSlug && body.live.celebrity.slug === ELINA_SLUG;
      if (!controller.signal.aborted && isElinaMissionLive && body.live.missionsAvailable === true) setVisibleFor(visibilityKey);
    })().catch(() => undefined);

    return () => controller.abort();
  }, [celebritySlug, locale, visibilityKey]);

  if (celebritySlug !== ELINA_SLUG || visibleFor !== visibilityKey) return null;
  const text = copy[locale];

  return <section className={styles.card} aria-labelledby={titleId}>
    <div className={styles.copy}>
      <p className={styles.eyebrow}>{text.eyebrow}</p>
      <h2 id={titleId}>{text.title}</h2>
      <p className={styles.count}>{text.count}</p>
      <Link className={styles.action} href={`/live/${elinaLiveSlug}/missions?locale=${locale}`}>{text.action}</Link>
    </div>
    <div className={styles.artworks} aria-hidden="true">
      {ARTWORKS.map((src) => <div className={styles.artwork} key={src}>
        <Image src={src} alt="" fill sizes="(max-width: 767px) 28vw, 160px" />
      </div>)}
    </div>
  </section>;
}
