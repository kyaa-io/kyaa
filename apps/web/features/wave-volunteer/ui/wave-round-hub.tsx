import Image from "next/image";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { CalendarDays, Clock, MapPin } from "@/components/fan-ui/fan-icons";
import { HomeNoticeParticipation } from "@/features/home/ui/home-notice-participation";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import type { AppLocale } from "@/i18n/locales";
import { WAVE_VOLUNTEER_NOTICE_SLUG, type VolunteerFormState } from "../domain";
import { volunteerCopy } from "../copy";
import { VolunteerForm } from "./volunteer-form";
import styles from "./wave-volunteer.module.css";

/** `/kyaa-wave-fanpage` without a round-1 query: round 2 (open to everyone) on top, round 1 (checked-in participants) as a record below.
 * `participation`: the round-2 notice is published, so its likes and comments can be read. */
export function WaveRoundHub({ locale, formState, participation }: { locale: AppLocale; formState: VolunteerFormState; participation: boolean }) {
  const contentLocale = locale === "ko" ? "ko" : "en";
  const t = volunteerCopy[contentLocale];
  const base = `/${WAVE_FANPAGE_SLUG}`;
  const roundOneHref = `${base}?round=1&locale=${locale}`;
  const facts = [
    { icon: CalendarDays, label: t.date, value: <time dateTime="2026-12-26">{t.dateValue}</time> },
    { icon: Clock, label: t.time, value: t.timeValue, role: "body" as const },
    { icon: MapPin, label: t.place, value: <>{t.placeName}<FanText role="meta" as="span" className={styles.address}>{t.placeAddress}</FanText></> },
  ];
  return <FanAppFrame locale={locale} mainId="wave-round-main" currentPath={base}>
    <FanContentContainer as="main" band="list" id="wave-round-main" className={styles.page} tabIndex={-1} lang={contentLocale}>
      <FanTabs label={t.rounds} current="2" items={[{ key: "2", label: t.round2, href: `${base}?locale=${locale}` }, { key: "1", label: t.round1, href: roundOneHref }]} className={styles.rounds} />
      <div className={styles.layout}>
        <header className={styles.head}>
          <FanHeading as="h1">{t.title}</FanHeading>
          <div className={styles.status}><FanTag tone={formState === "closed" ? "neutral" : "fan"}>{formState === "closed" ? t.closedTag : t.open}</FanTag></div>
          <dl className={styles.facts}>{facts.map(fact => <div key={fact.label} className={styles.fact}>
            <dt><FanIcon icon={fact.icon} size={20} /><span className={styles.srOnly}>{fact.label}</span></dt>
            <dd><FanText role={fact.role ?? "item"}>{fact.value}</FanText></dd>
          </div>)}</dl>
        </header>
        <section className={styles.about} aria-labelledby="wave-volunteer-about">
          <FanHeading as="h2" id="wave-volunteer-about">{t.about}</FanHeading>
          {t.aboutBody.map(line => <FanText key={line} role="body" as="p">{line}</FanText>)}
        </section>
        <div className={styles.apply}>
          <FanSurface className={styles.notices} aria-labelledby="wave-volunteer-notices" data-volunteer-notices="">
            <FanHeading as="h2" id="wave-volunteer-notices">{t.notices}</FanHeading>
            <ol>{t.noticeItems.map(item => <li key={item} data-row="checklist"><FanText role="body">{item}</FanText></li>)}</ol>
          </FanSurface>
          <VolunteerForm locale={contentLocale} state={formState} />
        </div>
        {participation && <div className={styles.participation}><HomeNoticeParticipation slug={WAVE_VOLUNTEER_NOTICE_SLUG} title={t.metaTitle} locale={locale} returnPath={base} /></div>}
        <section className={styles.roundOne} aria-labelledby="wave-round-one">
          <FanHeading as="h2" id="wave-round-one">{t.round1}</FanHeading>
          <FanSurface as="div" className={styles.roundOneCard}>
            <Image src="/images/kyaa-wave/dragon-hill-lodge-exterior.jpg" alt={t.round1Place} width={768} height={512} sizes="(min-width: 1024px) 200px, 120px" className={styles.roundOneImage} />
            <div className={styles.roundOneText}>
              <FanText role="item">{t.round1Title}</FanText>
              <FanText role="meta"><time dateTime="2026-10-22">{t.round1Date}</time> · {t.round1Place}</FanText>
              <FanAction href={roundOneHref} variant="secondary" size="sm">{t.round1Open}</FanAction>
            </div>
          </FanSurface>
        </section>
      </div>
    </FanContentContainer>
  </FanAppFrame>;
}
