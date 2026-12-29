import type { ReactNode } from "react";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import { creatorHomeCardCopy } from "@/features/groups/ui/creator-home-card-copy";
import type { AppLocale } from "@/i18n/locales";
import { KPEX_SLUG } from "../domain";
import { kpexCopy, kpexLocale } from "../copy";
import { KpexVenueMap } from "./kpex-venue-map";
import styles from "./kpex-rail.module.css";

/** A rail group: no box, a divider above (Figma 28:555). */
export function KpexRailGroup({ children, divided = false }: { children: ReactNode; divided?: boolean }) {
  return <div className={styles.group} data-divided={divided || undefined}>{children}</div>;
}

/** The mini calendar of other pages shows "No items yet" until a month is opened; KPEX states its one event as a line (Figma 28:555). */
export function KpexScheduleCard({ locale }: { locale: AppLocale }) {
  const card = creatorHomeCardCopy(locale);
  const event = kpexCopy[kpexLocale(locale)].schedule;
  return <section className={styles.schedule} aria-labelledby="kpex-schedule-title">
    <header className={styles.head}>
      <FanText as="h3" role="item" id="kpex-schedule-title" className={styles.title}>{card.schedule}</FanText>
      <FanSectionLink href={`/${KPEX_SLUG}?tab=calendar&locale=${locale}`}>{card.calendar}</FanSectionLink>
    </header>
    <div className={styles.event}><FanText as="p" role="item">{event.title}</FanText><FanText as="p" role="meta">{event.note}</FanText></div>
    <KpexVenueMap locale={locale} />
  </section>;
}
