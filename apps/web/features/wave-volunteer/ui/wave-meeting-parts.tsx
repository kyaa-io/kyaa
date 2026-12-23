"use client";

import Link from "@/components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useEffect, useState } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { fanLoginHref } from "@/components/login-href";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ChevronRight, LockKeyhole } from "@/components/fan-ui/fan-icons";
import { FanPostRow } from "@/components/fan-ui/fan-post-row";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanText } from "@/components/fan-ui/fan-text";
import { feedItemThumbnail } from "@/features/fan-posts/domain/post-thumbnail";
import { feedPageSchema } from "@/features/fan-posts/domain/feed";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { useFanpageResource } from "@/features/fanpage/ui/use-fanpage-resource";
import { waveSectionHref, type WaveSection } from "@/features/fanpage/ui/wave-navigation";
import { participationResponseSchema } from "@/features/connect/kyaa-wave-participation";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { meetingCopy } from "../meeting-copy";
import { WAVE_PUBLIC_COMMENT_NOTICE, WAVE_ROUND_TWO_NOTICE, sectionId, waveMeetingHref, type MeetingSection } from "../meetings";
import type { WaveRound } from "../domain";
import { useWaveGalleryState } from "./wave-gallery-state";
import styles from "./wave-meeting.module.css";

// One function for every render: useFanpageResource re-reads when `parse` changes, so an inline parser read the participation again on every render (12/19: 394 reads in 10 s on a 503).
const parseParticipation = (value: unknown) => participationResponseSchema.parse(value);

/** Whether the signed-in reader is a checked-in participant of round 1. The fans' posts on the brand home come from APIs that answer only to participants, so only
 * participants read that lane; everyone else reads the public notices. (Since 12/23 the round 1 meeting home's photos, notices and comments are for participants too; only the like count is public: server/wave/access.ts.) */
export type WaveStanding = "guest" | "unknown" | "joined" | "visitor";
/** Where the reader stands: not signed in, signed in but not (yet known to be) checked in, or checked in. `unknown` covers the time the check-in is still being read.
 * `enabled` false (a page that is not kyaa wave) skips the participation read; the answer is then never `joined`. */
export function useWaveStanding(enabled = true): WaveStanding {
  const auth = useByUsAuth();
  const participation = useFanpageResource(enabled && auth.ready && auth.authenticated ? "/api/kyaa-wave/participation" : null, parseParticipation);
  if (!auth.ready) return "unknown";
  if (!auth.authenticated) return "guest";
  if (!enabled) return "visitor";
  if (participation.state.status !== "ready") return "unknown";
  return participation.state.data.participation !== null ? "joined" : "visitor";
}

/** The anchor tabs under the meeting head. They follow the reader: the tab of the section at the top of the screen is the selected one. */
export function MeetingTabs({ round, locale }: { round: WaveRound; locale: AppLocale }) {
  const t = meetingCopy[locale === "ko" ? "ko" : "en"];
  const { empty: galleryEmpty } = useWaveGalleryState();
  const sections: MeetingSection[] = round === 1 ? ["info", ...(galleryEmpty ? [] : ["photos" as const]), "people", "news", "comments"] : ["info", "people", "news", "comments"];
  const labels: Record<MeetingSection, string> = { info: t.tabInfo, photos: t.tabPhotos, people: t.tabPeople, news: t.tabNews, comments: t.tabComments };
  const [current, setCurrent] = useState<MeetingSection>("info");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = window.innerHeight / 3;
      let found: MeetingSection = sections[0]!;
      for (const section of sections) {
        const node = document.getElementById(sectionId(section));
        if (node && node.getBoundingClientRect().top <= line) found = section;
      }
      setCurrent(found);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
    // `sections` is rebuilt from `round` and the gallery state on every render; those are its only inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, galleryEmpty]);
  const go = (section: MeetingSection) => () => {
    setCurrent(section);
    document.getElementById(sectionId(section))?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  return <FanTabs label={t.tabs} current={current} className={styles.tabs} items={sections.map(section => ({ key: section, label: labels[section], onSelect: go(section) }))} />;
}

const parseFeed = (value: unknown) => feedPageSchema.parse(value);

/** A public home notice (`/notices/<slug>`) as one row: round 2's own notice, and the notice of a round 1 program. */
export type WaveHomeNotice = { slug: string; title: string; publishedAt: string; likeCount: number; commentCount: number; thumbnail?: string | null };
export function HomeNoticeRow({ notice, locale }: { notice: WaveHomeNotice; locale: AppLocale }) {
  return <FanSurface as="div" appearance="list" className={styles.newsRows}>
    <FanPostRow href={`/notices/${notice.slug}?view=notice&locale=${locale}`} locale={locale} title={notice.title} thumbnail={notice.thumbnail} notice commentCount={notice.commentCount} likes={notice.likeCount} author="kyaa" time={notice.publishedAt} density="home" layout="stacked" />
  </FanSurface>;
}

/** The meeting's announcements. Round 2 shows its own notice; round 1 shows the official notices of the fan page. Both are public. */
export function MeetingNews({ round, locale, roundTwoNotice }: { round: WaveRound; locale: AppLocale; roundTwoNotice: { title: string; publishedAt: string; likeCount: number; commentCount: number } | null }) {
  const t = meetingCopy[locale === "ko" ? "ko" : "en"];
  const feed = useCommunityResource(round === 1 ? `/api/celebrities/${WAVE_FANPAGE_SLUG}/feed?locale=${toContentLocale(locale)}&source=official&news=notice&limit=20` : null, parseFeed, true, false, false, true);
  const returnTo = `/${WAVE_FANPAGE_SLUG}?round=${round}&locale=${locale}`;
  if (round === 2) {
    if (!roundTwoNotice) return <FanText role="meta">{t.newsEmpty}</FanText>;
    return <HomeNoticeRow notice={{ slug: WAVE_ROUND_TWO_NOTICE, ...roundTwoNotice }} locale={locale} />;
  }
  if (feed.state.status === "error") return <FanText role="meta">{feed.state.code === "UNAUTHENTICATED" || feed.state.code === "FAN_WEB_FORBIDDEN" ? t.newsEmpty : t.newsFailed} {feed.state.code === "UNAUTHENTICATED" ? null : <FanAction variant="text" onClick={feed.retry}>{t.retry}</FanAction>}</FanText>;
  if (feed.state.status !== "ready") return null;
  const items = feed.state.data.items.filter(item => item.kind === "notice" && item.slug !== WAVE_PUBLIC_COMMENT_NOTICE);
  if (!items.length) return <FanText role="meta">{t.newsEmpty}</FanText>;
  return <FanSurface as="div" appearance="list" className={styles.newsRows}>
    {items.map(item => item.kind === "notice" ? <FanPostRow key={item.id} href={`/c/${WAVE_FANPAGE_SLUG}/notices/${item.slug}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`} locale={locale} title={item.title} thumbnail={feedItemThumbnail(item)} notice commentCount={item.commentCount} likes={item.likeCount} views={item.viewCount} author="kyaa" time={item.publishedAt} density="home" layout="stacked" /> : null)}
  </FanSurface>;
}

/** One row of the participant space: its label and where it leads once open. */
export type ParticipantSpaceRow = { key: string; label: string; destination: string };

/** The participant space. It opens only for checked-in participants of round 1; everyone else sees it locked, with the way in (log in, then check in).
 * `rows` replaces round 1's rows (the program page lists its own sections); without it round 1 lists the participant pages of the fan page. */
export function ParticipantSpace({ round, locale, rows: ownRows }: { round: WaveRound; locale: AppLocale; rows?: ParticipantSpaceRow[] }) {
  const t = meetingCopy[locale === "ko" ? "ko" : "en"], auth = useByUsAuth();
  const participation = useFanpageResource(auth.ready && auth.authenticated ? "/api/kyaa-wave/participation" : null, parseParticipation);
  const joined = auth.authenticated && participation.state.status === "ready" && participation.state.data.participation !== null;
  const section = (key: WaveSection, label: string): ParticipantSpaceRow => ({ key, label, destination: waveSectionHref(key, locale) });
  const rows: ParticipantSpaceRow[] = round === 1
    ? ownRows ?? [section("introductions", t.space1.introductions), section("friends", t.space1.friends), section("live", t.space1.live), section("entries", t.space1.entries), section("home", t.space1.missions)]
    : [section("home", t.space)];
  const lockedHref = (destination: string): string | null => {
    if (!auth.ready) return null;
    if (!auth.authenticated) return fanLoginHref(locale, destination);
    if (participation.state.status !== "ready") return null;
    return `/connect/kyaa-wave/participate?${new URLSearchParams({ locale, returnTo: destination })}`;
  };
  const content = (row: { label: string }, open: boolean) => <><FanText role="item">{row.label}</FanText>{open ? <FanIcon icon={ChevronRight} size={20} /> : <FanIcon icon={LockKeyhole} size={20} className={styles.lock} />}</>;
  return <FanSurface as="div" appearance="list" data-wave-space={joined ? "open" : "locked"}>
    <ul className={styles.spaceList}>{rows.map(row => {
      // Round 2 has no space of its own yet: its row is always the lock, and only guests get a link (to log in).
      const open = round === 1 && joined;
      const roundTwoHref = (): string | null => {
        if (!auth.ready || auth.authenticated) return null;
        return fanLoginHref(locale, waveMeetingHref(2, locale));
      };
      const href: string | null = open ? row.destination : round === 2 ? roundTwoHref() : lockedHref(row.destination);
      return <li key={row.key} data-row="space">{href
        ? <Link className={styles.space} href={href as Route} aria-label={open ? row.label : t.spaceLocked.replace("{0}", row.label)}>{content(row, open)}</Link>
        : <div className={styles.space} aria-label={t.spaceLocked.replace("{0}", row.label)}>{content(row, false)}</div>}</li>;
    })}</ul>
  </FanSurface>;
}
