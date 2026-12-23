import { WAVE_FANPAGE_SLUG, WAVE_PROGRAMS, waveProgramHref } from "@/features/fanpage/domain/wave-programs";
import type { AppLocale } from "@/i18n/locales";
import type { WaveRound } from "./domain";

const BASE = `/${WAVE_FANPAGE_SLUG}`;

/** The home of one meeting (round). Every meeting has the same page; only the details behind it differ (round 1: programs, round 2: sign-up). */
export function waveMeetingHref(round: WaveRound, locale: AppLocale, anchor = ""): string {
  return `${BASE}?round=${round}&locale=${locale}${anchor}`;
}
/** Round 2 sign-up, one level below the meeting home. */
export function waveApplyHref(locale: AppLocale): string {
  return `${BASE}?round=2&step=apply&locale=${locale}`;
}
export function waveBrandHref(locale: AppLocale): string {
  return `${BASE}?locale=${locale}`;
}

export type WaveMeeting = {
  round: WaveRound;
  /** ISO date (Seoul) of the meeting day. */
  date: string;
  cover: { src: string; width: number; height: number };
  /** Facts that are the same in every language. */
  time: string | null;
};

export const WAVE_MEETINGS: readonly WaveMeeting[] = [
  { round: 2, date: "2026-12-26", cover: { src: "/images/kyaa-wave/round2-play-table-cover-v1.webp", width: 1600, height: 900 }, time: "14:00 – 19:00" },
  { round: 1, date: "2026-10-22", cover: { src: "/images/kyaa-wave/dragon-hill-lodge-exterior.jpg", width: 768, height: 512 }, time: "18:30 – 21:30" },
];

export function waveMeeting(round: WaveRound): WaveMeeting {
  return WAVE_MEETINGS.find(meeting => meeting.round === round)!;
}

/** Applications to round 2 close when the day starts in Seoul (same instant as the database function). Round 1 is over. */
const ROUND_TWO_CLOSES_AT = Date.parse("2026-12-26T00:00:00+09:00");
export function waveMeetingOpen(round: WaveRound, now: number): boolean {
  return round === 2 && now < ROUND_TWO_CLOSES_AT;
}

/** The round-2 like (the donation count) is its own event: open from the guide post until 1/25 ends in Seoul, a month past the meeting. */
const ROUND_TWO_LIKE_CLOSES_AT = Date.parse("2027-01-26T00:00:00+09:00");
export function waveLikeOpen(now: number): boolean {
  return now < ROUND_TWO_LIKE_CLOSES_AT;
}

/** Round 1 programs, in the order of the event. The details are in the participant space. */
export const WAVE_ROUND_ONE_PROGRAMS = WAVE_PROGRAMS.map(program => ({ key: program.key, name: program.name, href: (locale: AppLocale) => waveProgramHref(program.key, locale) }));

/** The round-2 home notice's slug, used to tell its news row from round 1's. */
export const WAVE_ROUND_TWO_NOTICE = "kyaa-wave-volunteer-2";
/** The notice whose comment thread is the comment section of the round 1 meeting home. Only checked-in participants of round 1 read it (server/wave/access.ts). */
export const WAVE_PUBLIC_COMMENT_NOTICE = "wave-home-cheer";

/** Anchors of the meeting home's sections; the tabs scroll to them. */
export type MeetingSection = "info" | "photos" | "people" | "news" | "comments";
export const sectionId = (section: MeetingSection) => `wave-${section}`;
