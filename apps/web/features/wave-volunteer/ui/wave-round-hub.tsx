import Image from "next/image";
import type { Route } from "next";
import Link from "@/components/fan-ui/hover-prefetch-link";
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
import { WaveLikeDonation } from "./wave-like-donation";
import { volunteerCopy } from "../copy";
import { VolunteerForm } from "./volunteer-form";
import styles from "./wave-volunteer.module.css";

const BASE = `/${WAVE_FANPAGE_SLUG}`;

function RoundTabs({ locale }: { locale: AppLocale }) {
  const t = volunteerCopy[locale === "ko" ? "ko" : "en"];
  return <FanTabs label={t.rounds} current="2" items={[{ key: "2", label: t.round2, href: `${BASE}?locale=${locale}` }, { key: "1", label: t.round1, href: `${BASE}?round=1&locale=${locale}` }]} className={styles.rounds} />;
}

/** `/kyaa-wave-fanpage` without a round query: the round-2 banner (whole card, one link to the event page), the round-2 notice
 * (why · who · when and where · what) and round 1 (checked-in participants) as a record below. Everything here is public. */
export function WaveRoundHub({ locale }: { locale: AppLocale }) {
  const contentLocale = locale === "ko" ? "ko" : "en";
  const t = volunteerCopy[contentLocale];
  const roundOneHref = `${BASE}?round=1&locale=${locale}`;
  return <FanAppFrame locale={locale} mainId="wave-round-main" currentPath={BASE}>
    <FanContentContainer as="main" band="list" id="wave-round-main" className={styles.page} tabIndex={-1} lang={contentLocale}>
      <RoundTabs locale={locale} />
      <section className={styles.banner} aria-label={t.round2} data-wave-banner="">
        <Link className={styles.bannerLink} href={`${BASE}?round=2&locale=${locale}` as Route}>
          <span className={styles.bannerText}>
            <FanHeading as="h2" variant="personal-page">{t.title}</FanHeading>
            <FanText role="meta">{t.bannerMeta}</FanText>
            <FanText role="banner-action" className={styles.bannerAction}>{t.bannerAction}</FanText>
          </span>
          <span className={styles.bannerArt}>
            <Image src="/images/connect/kyaa-wave/logo.svg" alt="" width={1164} height={563} sizes="(min-width: 1024px) 320px, 40vw" unoptimized />
          </span>
        </Link>
      </section>
      <article className={styles.notice} aria-labelledby="wave-round-notice">
        <header className={styles.noticeHead}>
          <FanTag tone="neutral">{t.noticeTag}</FanTag>
          <FanHeading as="h1" id="wave-round-notice">{t.noticeTitle}</FanHeading>
          <FanText role="meta"><time dateTime="2026-12-16">{t.noticeDate}</time></FanText>
        </header>
        {t.noticeSections.map(section => <section key={section.heading} className={styles.noticeSection}>
          <FanHeading as="h2">{section.heading}</FanHeading>
          {section.lines.map(line => <FanText key={line} role="body" as="p">{line}</FanText>)}
        </section>)}
      </article>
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
    </FanContentContainer>
  </FanAppFrame>;
}

/** `/kyaa-wave-fanpage?round=2`: the round-2 event page the banner opens. The like count is the donation count.
 * `participation`: the round-2 notice is published, so its likes and comments can be read. */
export function WaveVolunteerDetail({ locale, formState, participation }: { locale: AppLocale; formState: VolunteerFormState; participation: boolean }) {
  const contentLocale = locale === "ko" ? "ko" : "en";
  const t = volunteerCopy[contentLocale];
  const detailPath = `${BASE}?round=2`;
  const facts = [
    { icon: CalendarDays, label: t.date, value: <time dateTime="2026-12-26">{t.dateValue}</time> },
    { icon: Clock, label: t.time, value: t.timeValue, role: "body" as const },
    { icon: MapPin, label: t.place, value: <>{t.placeName}<FanText role="meta" as="span" className={styles.address}>{t.placeAddress}</FanText></> },
  ];
  return <FanAppFrame locale={locale} mainId="wave-round-main" currentPath={BASE}>
    <FanContentContainer as="main" band="list" id="wave-round-main" className={styles.page} tabIndex={-1} lang={contentLocale}>
      <RoundTabs locale={locale} />
      <div className={styles.layout}>
        <header className={styles.head}>
          <FanHeading as="h1">{t.title}</FanHeading>
          <div className={styles.status}><FanTag tone={formState === "closed" ? "neutral" : "fan"}>{formState === "closed" ? t.closedTag : t.open}</FanTag></div>
          <dl className={styles.facts}>{facts.map(fact => <div key={fact.label} className={styles.fact}>
            <dt><FanIcon icon={fact.icon} size={20} /><span className={styles.srOnly}>{fact.label}</span></dt>
            <dd><FanText role={fact.role ?? "item"}>{fact.value}</FanText></dd>
          </div>)}</dl>
        </header>
        {participation && <div className={styles.likeArea}><WaveLikeDonation slug={WAVE_VOLUNTEER_NOTICE_SLUG} locale={locale} returnPath={detailPath} /></div>}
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
        {participation && <div className={styles.participation}><HomeNoticeParticipation slug={WAVE_VOLUNTEER_NOTICE_SLUG} title={t.metaTitle} locale={locale} returnPath={detailPath} reactions={false} /></div>}
      </div>
    </FanContentContainer>
  </FanAppFrame>;
}
