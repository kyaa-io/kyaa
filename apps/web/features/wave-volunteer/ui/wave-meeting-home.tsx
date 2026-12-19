import Image from "next/image";
import Link from "@/components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { FanAction, FanActionStatus } from "@/components/fan-ui/fan-action";
import { FanHeading, FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowLeft, ArrowUpRight, CalendarDays, Clock, MapPin, Ticket } from "@/components/fan-ui/fan-icons";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { NoticeShare } from "@/components/notice/notice-share";
import { HomeNoticeParticipation } from "@/features/home/ui/home-notice-participation";
import { NoticeComments } from "@/features/fanpage/ui/notice-comments";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import type { PublishedCelebrity } from "@/server/content/content-domain";
import type { AppLocale } from "@/i18n/locales";
import { volunteerCopy } from "../copy";
import { VolunteerForm } from "./volunteer-form";
import type { VolunteerFormState, WaveRound } from "../domain";
import { meetingCopy } from "../meeting-copy";
import { WAVE_PUBLIC_COMMENT_NOTICE, WAVE_ROUND_ONE_PROGRAMS, WAVE_ROUND_TWO_NOTICE, sectionId, waveApplyHref, waveBrandHref, waveMeeting, waveMeetingHref, waveMeetingOpen } from "../meetings";
import { WaveLikeCard } from "./wave-like-card";
import { MeetingNews, MeetingTabs, ParticipantSpace } from "./wave-meeting-parts";
import { WaveMeetingBody } from "./wave-gallery-state";
import { WavePhotosSection } from "./wave-photos-section";
import styles from "./wave-meeting.module.css";

type Props = {
  locale: AppLocale;
  round: WaveRound;
  /** Round 2 only: whether applications are open. `soon` hides the tag and the join button until the table exists. */
  formState: VolunteerFormState;
  /** Round 2 only: the home notice that carries its likes and comments is published. */
  participation: boolean;
  /** Round 2 only: the notice's own words for the 소식 row. The fan page feed is for checked-in participants, so a guest reads the round-2 notice from here. */
  roundTwoNotice?: { title: string; publishedAt: string; likeCount: number; commentCount: number } | null;
  /** Round 1 only: how many people checked in. Null or 0 leaves the row out. */
  checkinCount?: number | null;
  socialLinks: PublishedCelebrity["socialLinks"];
  now: number;
};

function OtherMeetings({ round, locale, now, className }: { round: WaveRound; locale: AppLocale; now: number; className: string }) {
  const t = meetingCopy[locale === "ko" ? "ko" : "en"], other: WaveRound = round === 1 ? 2 : 1, meeting = waveMeeting(other);
  const status = waveMeetingOpen(other, now) ? t.open : t.closed;
  return <section className={`${styles.others} ${className}`} aria-labelledby={`wave-others-${className}`}>
    <FanSectionHeader title={t.others} id={`wave-others-${className}`} />
    <Link className={styles.otherMeeting} href={waveMeetingHref(other, locale) as Route}>
      <span className={styles.otherThumb}><Image src={meeting.cover.src} alt="" fill sizes="112px" /></span>
      <span className={styles.otherText}>
        <FanText role="item">{t.names[other]}</FanText>
        <FanText role="meta">{status} · {t.cardDate[other]} · {t.placeShort[other]}</FanText>
      </span>
    </Link>
  </section>;
}

/** `/kyaa-wave-fanpage?round=1|2`: the home of one meeting. Both rounds share one frame; only the details differ. Everything here is public except the participant space. */
export function WaveMeetingHome({ locale, round, formState, participation, roundTwoNotice = null, checkinCount = null, socialLinks, now }: Props) {
  const contentLocale = locale === "ko" ? "ko" : "en";
  const t = meetingCopy[contentLocale], v = volunteerCopy[contentLocale], meeting = waveMeeting(round);
  const name = t.names[round], returnPath = `/${WAVE_FANPAGE_SLUG}?round=${round}`;
  const applying = round === 2 && formState === "open";
  const statusTag = round === 1 ? t.closed : formState === "open" ? t.open : formState === "closed" ? t.closed : null;
  const address = t.address[round];
  const facts = [
    { icon: CalendarDays, label: v.date, value: <time dateTime={meeting.date}>{t.dateValue[round]}</time>, role: "item" as const },
    { icon: Clock, label: v.time, value: meeting.time, role: "body" as const },
    ...(round === 2 ? [{ icon: Ticket, label: t.fee, value: t.feeValue, role: "body" as const }] : []),
    { icon: MapPin, label: v.place, value: <>{t.place[round]}{address && <FanText role="meta" as="span">{address}</FanText>}</>, role: "item" as const },
  ];
  // Order as in Figma 58:665: round 1 host, guest, live, participants (58:1894); round 2 host, organization, place (58:1702).
  const peopleRows = round === 1
    ? [["host", t.roles.host, t.peopleValues.host], ["guest", t.roles.guest, t.peopleValues.guest], ["live", t.roles.live, t.peopleValues.live],
      ...(checkinCount ? [["participants", t.roles.participants, t.peopleValues.checkins.replace("{0}", checkinCount.toLocaleString(contentLocale))]] : [])]
    : [["host", t.roles.host, t.peopleValues.host], ["organization", t.roles.organization, t.peopleValues.organization], ["partner", t.roles.partner, t.peopleValues.partner]];
  const showLike = round === 1 || participation;
  return <FanAppFrame locale={locale} mainId="wave-meeting-main" currentPath={`/${WAVE_FANPAGE_SLUG}`}>
    <FanContentContainer as="main" id="wave-meeting-main" className={styles.page} tabIndex={-1} lang={contentLocale}>
      <FanAction variant="text" href={waveBrandHref(locale)} leadingIcon={<FanIcon icon={ArrowLeft} size={20} />} className={styles.back}>{t.back}</FanAction>
      <div className={styles.meeting} data-wave-meeting={round}>
        <header className={styles.head}>
          <div className={styles.cover}><Image src={meeting.cover.src} alt={t.coverAlt[round]} fill sizes="(min-width: 1024px) 480px, calc(100vw - 32px)" priority /></div>
          <div className={styles.info}>
            <div className={styles.titleBlock}>
              {statusTag && <div className={styles.status}><FanTag tone={round === 2 && formState === "open" ? "fan" : "neutral"}>{statusTag}</FanTag></div>}
              <div className={styles.titleRow}>
                <FanHeading as="h1">{name}</FanHeading>
                <NoticeShare title={name} locale={locale} iconOnly />
              </div>
            </div>
            <dl className={styles.facts}>{facts.map(fact => <div key={fact.label} className={styles.fact}>
              <dt><FanIcon icon={fact.icon} size={20} /><span className={styles.srOnly}>{fact.label}</span></dt>
              <dd><FanText role={fact.role}>{fact.value}</FanText></dd>
            </div>)}</dl>
            {applying && <FanAction href={waveApplyHref(locale)} variant="secondary" className={styles.join}>{t.join}</FanAction>}
            {round === 1 && <div className={styles.closedAction}><FanActionStatus tone="closed">{t.closedAction}</FanActionStatus></div>}
          </div>
        </header>
        <aside className={styles.rail}>
          {showLike && <WaveLikeCard round={round} locale={locale} returnPath={returnPath} />}
          <OtherMeetings round={round} locale={locale} now={now} className={styles.othersRail} />
        </aside>
        <WaveMeetingBody>
          <MeetingTabs round={round} locale={locale} />
          <section id={sectionId("info")} className={round === 2 ? `${styles.section} ${styles.stack}` : styles.section} aria-labelledby="wave-info-heading">
            {round === 2 ? <>
              <div className={styles.group}>
                <FanSectionHeader title={v.about} id="wave-info-heading" />
                {v.aboutBody.map(line => <FanText key={line} role="body" as="p">{line}</FanText>)}
              </div>
              <div className={styles.group}>
                <FanSectionHeader title={t.schedule} />
                <FanSurface as="div" appearance="list"><dl className={styles.table}>{t.scheduleRows.map(([time, label]) => <div key={time} className={`${styles.tableRow} ${styles.scheduleRow}`}>
                  <dt><FanText role="meta">{time}</FanText></dt><dd><FanText role="item">{label}</FanText></dd>
                </div>)}</dl></FanSurface>
              </div>
            </> : <>
              <FanSectionHeader title={t.programs} id="wave-info-heading" />
              <FanSurface as="div" appearance="list"><ul className={styles.programs}>{WAVE_ROUND_ONE_PROGRAMS.map(program => <li key={program.key} data-row="program">
                <Link href={program.href(locale) as Route}><FanText role="item">{program.name}</FanText><FanIcon icon={ArrowUpRight} size={20} /></Link>
              </li>)}</ul></FanSurface>
            </>}
          </section>
          {round === 1 && <WavePhotosSection locale={locale} label={t.media} socialLinks={socialLinks} />}
          <section id={sectionId("people")} className={styles.section} aria-labelledby="wave-people-heading">
            <FanSectionHeader title={t.people} id="wave-people-heading" />
            <FanSurface as="div" appearance="list"><dl className={styles.table}>{peopleRows.map(([key, role, value]) => <div key={key} className={styles.tableRow}>
              <dt><FanText role="meta">{role}</FanText></dt><dd><FanText role="item">{value}</FanText></dd>
            </div>)}</dl></FanSurface>
          </section>
          <section id={sectionId("news")} className={styles.section} aria-labelledby="wave-news-heading">
            <FanSectionHeader title={t.news} id="wave-news-heading" />
            <MeetingNews round={round} locale={locale} roundTwoNotice={roundTwoNotice} />
          </section>
          <section className={styles.section} aria-label={t.space}>
            {round === 1 && <FanSectionHeader title={t.space} />}
            <ParticipantSpace round={round} locale={locale} />
          </section>
        </WaveMeetingBody>
        <OtherMeetings round={round} locale={locale} now={now} className={styles.othersMobile} />
        {round === 2 && participation && <div id={sectionId("comments")} className={styles.comments}>
          <HomeNoticeParticipation slug={WAVE_ROUND_TWO_NOTICE} title={name} locale={locale} returnPath={returnPath} reactions={false} share={false} guestBox />
        </div>}
        {round === 1 && <section id={sectionId("comments")} className={styles.comments} aria-label={t.comments}>
          <NoticeComments slug={WAVE_FANPAGE_SLUG} noticeSlug={WAVE_PUBLIC_COMMENT_NOTICE} locale={locale} guestBox returnTo={`${returnPath}&locale=${locale}#${sectionId("comments")}`} />
        </section>}
      </div>
    </FanContentContainer>
  </FanAppFrame>;
}

/** `/kyaa-wave-fanpage?round=2&step=apply`: the sign-up, one level below the round-2 home. */
export function WaveApply({ locale, formState }: { locale: AppLocale; formState: VolunteerFormState }) {
  const contentLocale = locale === "ko" ? "ko" : "en";
  const t = meetingCopy[contentLocale], v = volunteerCopy[contentLocale], meeting = waveMeeting(2);
  const facts = [
    { icon: CalendarDays, label: v.date, value: <time dateTime={meeting.date}>{t.dateValue[2]}</time>, role: "item" as const },
    { icon: Clock, label: v.time, value: meeting.time, role: "body" as const },
    { icon: Ticket, label: t.fee, value: t.feeValue, role: "body" as const },
    { icon: MapPin, label: v.place, value: <>{t.place[2]}<FanText role="meta" as="span">{t.address[2]}</FanText></>, role: "item" as const },
  ];
  return <FanAppFrame locale={locale} mainId="wave-meeting-main" currentPath={`/${WAVE_FANPAGE_SLUG}`}>
    <FanContentContainer as="main" id="wave-meeting-main" className={styles.page} tabIndex={-1} lang={contentLocale}>
      <FanAction variant="text" href={waveMeetingHref(2, locale)} leadingIcon={<FanIcon icon={ArrowLeft} size={20} />} className={styles.back}>{t.names[2]}</FanAction>
      <div className={styles.apply} data-wave-apply="">
        <header className={styles.applyHead}>
          {formState !== "soon" && <div className={styles.status}><FanTag tone={formState === "closed" ? "neutral" : "fan"}>{formState === "closed" ? v.closedTag : v.open}</FanTag></div>}
          <FanHeading as="h1">{v.title}</FanHeading>
          <dl className={styles.facts}>{facts.map(fact => <div key={fact.label} className={styles.fact}>
            <dt><FanIcon icon={fact.icon} size={20} /><span className={styles.srOnly}>{fact.label}</span></dt>
            <dd><FanText role={fact.role}>{fact.value}</FanText></dd>
          </div>)}</dl>
        </header>
        <FanSurface className={styles.notices} aria-labelledby="wave-volunteer-notices" data-volunteer-notices="">
          <FanHeading as="h2" id="wave-volunteer-notices">{v.notices}</FanHeading>
          <ol>{v.noticeItems.map(item => <li key={item} data-row="checklist"><FanText role="body">{item}</FanText></li>)}</ol>
        </FanSurface>
        <div className={styles.applyForm}><VolunteerForm locale={contentLocale} state={formState} /></div>
      </div>
    </FanContentContainer>
  </FanAppFrame>;
}
