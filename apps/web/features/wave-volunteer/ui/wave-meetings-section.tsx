import Image from "next/image";
import Link from "@/components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { meetingCopy } from "../meeting-copy";
import { WAVE_MEETINGS, waveMeetingHref, waveMeetingOpen } from "../meetings";
import styles from "./wave-meeting.module.css";

/** The 모임 section of kyaa wave's brand home: one card per meeting (round), newest first. Each card opens that meeting's home. */
export function WaveMeetingsSection({ locale, now }: { locale: AppLocale; now: number }) {
  const t = meetingCopy[locale === "ko" ? "ko" : "en"];
  return <section className={styles.meetings} aria-labelledby="wave-meetings-heading" data-wave-meetings="">
    <FanSectionHeader title={t.meetings} id="wave-meetings-heading" />
    <ul className={styles.meetingCards}>{WAVE_MEETINGS.map(meeting => {
      const open = waveMeetingOpen(meeting.round, now);
      return <li key={meeting.round} data-row="meeting">
        <FanSurface as="div" className={styles.meetingCard}>
          <Link className={styles.meetingLink} href={waveMeetingHref(meeting.round, locale) as Route}>
            <span className={styles.meetingCover}><Image src={meeting.cover.src} alt="" fill sizes="(min-width: 1024px) 320px, 45vw" /></span>
            <span className={styles.meetingText}>
              <FanText role="item">{t.names[meeting.round]}</FanText>
              <span className={styles.meetingMeta}><FanText role="meta" as="span">{t.cardDate[meeting.round]}</FanText><FanTag tone={open ? "fan" : "neutral"}>{open ? t.open : t.closed}</FanTag></span>
              <FanText role="meta">{t.placeShort[meeting.round]}</FanText>
            </span>
          </Link>
        </FanSurface>
      </li>;
    })}</ul>
  </section>;
}
