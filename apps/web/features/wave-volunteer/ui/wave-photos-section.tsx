"use client";

import { CreatorMediaPanel } from "@/features/media/ui/creator-media-panel";
import type { PublishedCelebrity } from "@/server/content/content-domain";
import type { AppLocale } from "@/i18n/locales";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { sectionId } from "../meetings";
import { useWaveGalleryState } from "./wave-gallery-state";
import styles from "./wave-meeting.module.css";

/** Round 1's gallery section. The panel stays mounted so it can keep reading; when it has nothing to show the section itself is hidden, so no empty strip is left between its neighbours. */
export function WavePhotosSection({ locale, label, socialLinks }: { locale: AppLocale; label: string; socialLinks: PublishedCelebrity["socialLinks"] }) {
  const { empty, setEmpty } = useWaveGalleryState();
  return <section id={sectionId("photos")} className={styles.section} aria-label={label} hidden={empty || undefined}>
    <CreatorMediaPanel slug={WAVE_FANPAGE_SLUG} locale={locale} socialLinks={socialLinks} preview onEmptyChange={setEmpty} />
  </section>;
}
