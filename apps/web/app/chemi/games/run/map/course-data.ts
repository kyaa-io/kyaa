import { ANDONG_COURSE } from "@/features/chemi/games/content-course";
import type { FieldTint } from "../render";

export const COURSE_ID = ANDONG_COURSE.id;
export const COURSE_PATH = `/chemi/games/run/map/${COURSE_ID}`;
export const COURSE_ART = `/chemi/course/${COURSE_ID}`;
export const COURSE_HERO = `${COURSE_ART}/hero-v1.webp`;
export const COURSE_STAMP = `${COURSE_ART}/stamp-v1.webp`;
export const COURSE_STAMP_GOLD = `${COURSE_ART}/stamp-gold-v1.webp`;
export const cardArt = (index: number) => `${COURSE_ART}/card-v1-${index + 1}.webp`;
/** Guest presses wait here for the sign-in round trip (the user leaves the page and comes back). */
export const GUEST_KEY = `kyaa:chemi:course:${COURSE_ID}:guest`;
export const GUEST_KEEP_MS = 30 * 60 * 1000;

/** Place names exactly as the video shows them (Korean), with the seconds into the video where each section starts. */
export const SECTIONS = [
  { ko: "양평 휴게소", seconds: ANDONG_COURSE.sections[0].sourceSeconds },
  { ko: "런앤뮤직 페스티벌", seconds: ANDONG_COURSE.sections[1].sourceSeconds },
  { ko: "호텔 찜닭 야식", seconds: ANDONG_COURSE.sections[2].sourceSeconds },
  { ko: "하회마을", seconds: ANDONG_COURSE.sections[3].sourceSeconds },
  { ko: "월영교 야경", seconds: ANDONG_COURSE.sections[4].sourceSeconds },
] as const;

export function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Opens the source video at the moment of the scene. */
export function sceneLink(index: number) {
  return `https://www.youtube.com/watch?v=${ANDONG_COURSE.videoId}&t=${SECTIONS[index].seconds}s`;
}

/** One flat colour per section over the shared street so the five places read differently. */
export const TINTS: readonly FieldTint[] = [
  { color: "#ffd9a8", alpha: 0.18 },
  { color: "#c2185b", alpha: 0.26 },
  { color: "#1c2a3d", alpha: 0.36 },
  { color: "#e9b86a", alpha: 0.2 },
  { color: "#142a5e", alpha: 0.42 },
];
