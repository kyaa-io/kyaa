import type en from "@/features/chemi/i18n/locales/en/personality.json";
import type { MatchPair, PersonalityCreator } from "@/features/chemi/domain/personality-match";

export type PersonalityCopy = {
  ui: typeof en.ui;
  quiz: typeof en.quiz;
  match: typeof en.match;
};

export type PairText = { clash: string; fix: string; scene: string; line: string };

export type MatchCards = {
  shapeName: string;
  mine: string;
  creator: string;
  talk: string;
  spice: string;
  pair: PairText;
};

/** 내 4글자와 최애가 만나는 다섯 칸의 문장. 한 칸이라도 없으면 null(그 최애는 열지 않는다). */
export function matchCards(match: PersonalityCopy["match"], pair: MatchPair): MatchCards | null {
  const text = (match.pairs as Record<string, Record<string, PairText>>)[pair.creator]?.[pair.fan];
  const fan = (match.fanBring as Record<string, string>)[pair.fan];
  const shapeName = (match.shapeName as Record<string, string>)[pair.shape];
  const talk = (match.talk as Record<string, string>)[pair.shape];
  const spice = (match.spice as Record<string, string>)[`${pair.fanFirst}${pair.creatorFirst}`];
  const creator = (match.creatorBring as Record<PersonalityCreator, string>)[pair.creator];
  if (!text || !fan || !shapeName || !talk || !spice || !creator) return null;
  return { shapeName, mine: fan, creator, talk, spice, pair: text };
}

/** 16 Personalities 무료 검사. 언어마다 홈 주소가 다르다(2026-11-28 열어서 확인). 영어만 검사 시작 주소. */
const externalPaths: Record<string, string> = {
  en: "/free-personality-test", ko: "/ko", ja: "/ja", "zh-Hans": "/ch", "zh-Hant": "/tw", es: "/es", id: "/id",
  vi: "/vi", th: "/th", pt: "/br", fr: "/fr", ru: "/ru", mn: "/mn",
};
export function externalTestUrl(locale: string) {
  return `https://www.16personalities.com${externalPaths[locale] ?? externalPaths.en}`;
}
