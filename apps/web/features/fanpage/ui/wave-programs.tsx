"use client";
import { useEffect, useState } from "react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { ArrowUpRight, Check, Lightbulb, MessageCircle, Users } from "lucide-react";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { notifyFanActivityUpdated, subscribeFanActivityUpdates } from "@/components/fan-ui/fan-activity-updates";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading, FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowLeft } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import { NoticeBody } from "@/components/notice/notice-body";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { noticeSchema } from "@/features/fan-posts/domain/content";
import { parseNoticeDocument } from "@/server/notice/notice-domain";
import { FanPostFeed } from "@/features/fan-posts/ui/fan-post-feed";
import type { AppLocale } from "@/i18n/locales";
import { waveEngagementCopy } from "@/i18n/catalogs/features__fanpage__wave-engagement";
import { waveProgramsCopy } from "@/i18n/catalogs/features__fanpage__wave-programs";
import { waveHomeCheerCopy } from "@/i18n/catalogs/features__fanpage__wave-home-cheer";
import { waveMissionsCopy } from "@/i18n/catalogs/features__fanpage__wave-missions";
import { OriginalAwareText } from "@/features/content-safety/ui/original-content";
import { WAVE_FANPAGE_SLUG, WAVE_PROGRAMS, waveProgramHref, waveProgramStampsSchema, waveRoundOneHref, type WaveProgramKey } from "../domain/wave-programs";
import { waveMissionProgressSchema } from "../domain/wave-missions";
import { waveMeetingHref } from "@/features/wave-volunteer/meetings";
import { meetingCopy } from "@/features/wave-volunteer/meeting-copy";
import { HomeNoticeRow, ParticipantSpace, useWaveStanding, type WaveHomeNotice } from "@/features/wave-volunteer/ui/wave-meeting-parts";
import { useFanpageResource } from "./use-fanpage-resource";
import { useCommunityResource } from "./use-community-resource";
import { NoticeComments } from "./notice-comments";
import { WaveMissionsHome } from "./wave-missions";
import styles from "./wave-programs.module.css";

const icons = [MessageCircle, Lightbulb, Users];
const parseStamps = (value: unknown) => waveProgramStampsSchema.parse(value);
const parseMissions = (value: unknown) => waveMissionProgressSchema.parse(value);
const parseNotice = (value: unknown) => { const notice = noticeSchema.parse(value); return { ...notice, body: parseNoticeDocument(notice.body) }; };
export function WaveProgramStamps({ locale, program, revision = 0 }: { locale: AppLocale; program?: WaveProgramKey; revision?: number }) {
  const auth = usePrivy(), session = useByUsSession(), copy = waveProgramsCopy(locale);
  const resource = useFanpageResource(auth.ready && auth.authenticated ? `/api/celebrities/${WAVE_FANPAGE_SLUG}/programs/stamps?revision=${revision}` : null, parseStamps);
  const ready = auth.ready && (!auth.authenticated || session.ready || Boolean(session.error));
  const returnTo = program ? waveProgramHref(program, locale) : waveRoundOneHref(locale);
  const entries = program ? WAVE_PROGRAMS.filter(item => item.key === program) : WAVE_PROGRAMS;
  return <aside className={styles.panel} aria-label={copy.stamps}>
    <h2 className={styles.heading}>{copy.stamps}</h2>
    <p className={styles.intro}>{copy.stampHelp}</p>
    <p className={styles.intro}>{copy.rewardHelp}</p>
    {!ready || auth.authenticated && resource.state.status === "loading" ? <p role="status">{copy.loading}</p> : !auth.authenticated ? <FanAction href={`/login?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`}>{copy.login}</FanAction> : resource.state.status === "error" ? <p role="alert">{copy.error} <FanAction variant="text" onClick={resource.retry}>{copy.retry}</FanAction></p> : null}
    <ul className={styles.stamps}>{entries.map(item => {
      const index = WAVE_PROGRAMS.findIndex(value => value.key === item.key), Icon = icons[index];
      const earned = ready && auth.authenticated && resource.state.status === "ready" && resource.state.data.stamps.some(stamp => stamp.program === item.key);
      const label = !ready || auth.authenticated && resource.state.status === "loading" ? copy.loading : !auth.authenticated ? copy.loginHint : resource.state.status === "error" ? copy.error : earned ? copy.earned : copy.locked;
      return <li className={styles.stamp} key={item.key}><span className={styles.seal} data-earned={earned}><Icon aria-hidden="true" size={28} /></span><div><strong>{item.name}</strong><small>{earned && <Check aria-hidden="true" size={14} />} {label}</small></div></li>;
    })}</ul>
  </aside>;
}
export function WaveMissionProgress({ locale }: { locale: AppLocale }) {
  const auth = usePrivy(), session = useByUsSession(), copy = waveMissionsCopy(locale), programCopy = waveProgramsCopy(locale);
  const { state, retry } = useFanpageResource(auth.ready && auth.authenticated ? `/api/celebrities/${WAVE_FANPAGE_SLUG}/missions` : null, parseMissions, true);
  useEffect(() => {
    if (!auth.ready || !auth.authenticated || !session.ready) return;
    const refresh = () => { if (document.visibilityState === "visible") retry(); };
    const timer = window.setInterval(refresh, 10000);
    return () => window.clearInterval(timer);
  }, [auth.ready, auth.authenticated, session.ready, session.ownerId, retry]);
  useEffect(() => auth.ready && auth.authenticated ? subscribeFanActivityUpdates(session.ownerId ?? auth.user?.id, retry) : undefined, [auth.ready, auth.authenticated, auth.user?.id, session.ownerId, retry]);
  if (auth.ready && auth.authenticated && state.status === "ready") {
    return <WaveMissionsHome locale={locale} progress={state.data.progress} stamps={state.data.stamps} />;
  }
  return <section className={styles.missionState} aria-label={copy.title}>
    <FanSectionHeader title={copy.title} />
    {!auth.ready || auth.authenticated && state.status === "loading" ? <p role="status">{programCopy.loading}</p>
      : !auth.authenticated ? <FanAction href={`/login?locale=${locale}&returnTo=${encodeURIComponent(waveRoundOneHref(locale))}`}>{programCopy.login}</FanAction>
      : state.status === "error" ? <p role="alert">{["FAN_WEB_FORBIDDEN", "WAVE_CHECKIN_REQUIRED"].includes(state.code) ? copy.participationRequired : copy.error} <FanAction variant="text" onClick={retry}>{programCopy.retry}</FanAction></p> : null}
  </section>;
}
export function WaveProgramsHome({ locale }: { locale: AppLocale }) {
  const copy = waveProgramsCopy(locale);
  return <section id="wave-missions" className={styles.missionAnchor} tabIndex={-1} aria-label={copy.programs}><WaveMissionProgress locale={locale} /><div className={styles.main}>
    <FanSectionHeader title={copy.programs} />
    <ol className={styles.list}>{WAVE_PROGRAMS.map((program, index) => <li key={program.key}><Link className={styles.program} href={waveProgramHref(program.key, locale) as Route}><span aria-hidden="true">0{index + 1}</span><strong><OriginalAwareText text={program.name} locale={locale} /></strong><ArrowUpRight aria-hidden="true" size={20} /></Link></li>)}</ol>
  </div><WaveHomeCheer locale={locale} /></section>;
}
function WaveHomeCheer({ locale }: { locale: AppLocale }) {
  const auth = usePrivy(), session = useByUsSession(), copy = waveHomeCheerCopy(locale);
  const returnTo = waveRoundOneHref(locale, "#wave-home-cheer");
  return <section id="wave-home-cheer" className={styles.cheer} aria-label={copy.title}>
    <FanSectionHeader title={copy.title} description={copy.description} />
    <NoticeComments slug={WAVE_FANPAGE_SLUG} noticeSlug="wave-home-cheer" locale={locale} returnTo={returnTo} onChanged={() => notifyFanActivityUpdated(session.ownerId ?? auth.user?.id)} />
  </section>;
}
/** Program anchors: the rows of the participant space lead to these sections of the same page. */
const PROGRAM_SECTIONS = { posts: "wave-program-posts", comments: "wave-program-comments", stamps: "wave-program-stamps" } as const;

/** `/kyaa-wave-fanpage/programs/<program>` (Figma 58:665 ⑤): the program's title, date and place, its public notice (`notice`, left out when the program has none),
 * and the participant space in the rail. Everything above is public. A checked-in participant also gets, below, the program's own introduction and its posts
 * (the thank-you notes), comments and stamp, which the space's rows open; for everyone else those rows stay locked and lead to log in or check in. */
export function WaveProgramPage({ locale, program, notice = null }: { locale: AppLocale; program: WaveProgramKey; notice?: WaveHomeNotice | null }) {
  const copy = waveProgramsCopy(locale), t = meetingCopy[locale === "ko" ? "ko" : "en"], selected = WAVE_PROGRAMS.find(item => item.key === program)!;
  const joined = useWaveStanding() === "joined";
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  const returnTo = waveProgramHref(program, locale);
  // The program's introduction is a notice of the participant space, so only a participant reads it.
  const intro = useCommunityResource(joined ? `/api/celebrities/${WAVE_FANPAGE_SLUG}/notices/${program}?locale=ko` : null, parseNotice);
  const spaceRows = (Object.keys(PROGRAM_SECTIONS) as (keyof typeof PROGRAM_SECTIONS)[]).map(key => ({ key, label: t.program1[key], destination: `${returnTo}#${PROGRAM_SECTIONS[key]}` }));
  return <FanAppFrame locale={locale} mainId="wave-program-main" currentPath={`/${WAVE_FANPAGE_SLUG}`}><FanContentContainer as="main" id="wave-program-main" className={styles.detail} tabIndex={-1}>
    <FanAction variant="text" href={waveMeetingHref(1, locale)} leadingIcon={<FanIcon icon={ArrowLeft} size={20} />} className={styles.back}>{t.names[1]}</FanAction>
    <div className={styles.layout} data-wave-program={program}>
      <div className={styles.reading}>
        <header className={styles.programHead}>
          <FanHeading as="h1"><OriginalAwareText text={selected.name} locale={locale} /></FanHeading>
          <FanText role="meta"><time dateTime="2026-10-22">{t.cardDate[1]}</time> · {t.placeShort[1]}</FanText>
        </header>
        {notice && <section className={styles.block} aria-labelledby="wave-program-notices">
          <FanSectionHeader title={t.notices} id="wave-program-notices" />
          <HomeNoticeRow notice={notice} locale={locale} />
        </section>}
      </div>
      <section className={`${styles.block} ${styles.space}`} aria-labelledby="wave-program-space">
        <FanSectionHeader title={t.space} id="wave-program-space" />
        <ParticipantSpace round={1} locale={locale} rows={spaceRows} />
      </section>
      {joined && <div className={styles.participant}>
        {intro.state.status === "ready" ? <div className={program === "live-insight" ? styles.programIntro : undefined}><NoticeBody document={intro.state.data.body} locale={locale} /></div> : intro.state.status === "error" ? <p role="alert">{contentCopy(locale).failed} <FanAction variant="text" onClick={intro.retry}>{copy.retry}</FanAction></p> : <p role="status">{copy.loading}</p>}
        <section id={PROGRAM_SECTIONS.posts} className={styles.anchor}>
          <FanPostFeed slug={WAVE_FANPAGE_SLUG} creatorName="Kyaa Wave" locale={locale} program={program} returnTo={returnTo} allowMembers={false} hideHeading intro={program === "live-insight" ? waveEngagementCopy(locale).insightIntro : copy.intro} onPosted={refresh} />
        </section>
        <section id={PROGRAM_SECTIONS.comments} className={styles.anchor}>
          <NoticeComments slug={WAVE_FANPAGE_SLUG} noticeSlug={program} locale={locale} returnTo={returnTo} onPosted={refresh} />
        </section>
        <div id={PROGRAM_SECTIONS.stamps} className={styles.anchor}><WaveProgramStamps locale={locale} program={program} revision={revision} /></div>
      </div>}
    </div>
  </FanContentContainer></FanAppFrame>;
}
