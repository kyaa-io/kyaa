import type catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { tarotFace } from "@/features/chemi/tarot/deck";
import { isTarotCharacter, tarotCharacter } from "@/features/chemi/tarot/script";
import { parseAppLocale } from "@/i18n/locales";
import type { dailyOverview } from "@/server/chemi-engine/moabogi";
import { luckValue } from "../fortune/deep/copy";
import { extremeFields } from "../fortune/more";
import { branches, type Branch } from "../saju/chart";
import { pillarLabel, relationKinds, sajuTerms } from "../saju/terms-i18n";
import { reasonView } from "../star/copy";
import { starSignName, type ZodiacSign } from "../star/copy";
import { signList } from "../star/reading";
import { localizedTarot } from "./tarot-names";

export type OverviewResult = {
  state: "result";
  day: string;
  overview: ReturnType<typeof dailyOverview>;
  summary: string;
  cardName: string;
  /** 태어난 날의 태양 별자리. 시각을 몰라 그날 별자리가 바뀌면 두 개다. */
  sunSigns: ZodiacSign[];
};

export type CardTier = "normal" | "rare" | "epic" | "legend";

/** 카드 등급은 총점 등급을 따른다: 쉬어 가는 날·조심 = 노멀, 무난 = 레어, 좋은 날 = 에픽, 가장 좋은 날 = 레전드. 패스포트 등급 이름(브론즈·실버·골드)은 쓰지 않는다. */
export function cardTier(gradeMin: number): CardTier {
  if (gradeMin >= 90) return "legend";
  if (gradeMin >= 80) return "epic";
  if (gradeMin >= 70) return "rare";
  return "normal";
}

/** 서버가 주는 행운색 이름(한국어)의 견본 색. 다섯 가지뿐이다. */
const swatches: Record<string, string> = { 초록: "#4fae7d", 빨강: "#e65a5a", 노랑: "#f0be32", 하양: "#ffffff", 검정: "#1c1c1c" };

export const dayArt = (branch: number) => `/chemi/moabogi/day-${String(branch + 1).padStart(2, "0")}-v1.webp`;
export const signArt = (sign: ZodiacSign) => `/chemi/moabogi/sign-${sign}-v1.webp`;
export const frameArt = (tier: CardTier) => `/chemi/moabogi/frame-${tier}-v1.webp`;
export const faceArt = (character: string) => `/chemi/moabogi/face-${character}-v1.webp`;

export type CardPick = { label: string; art: string; rotate: boolean; name: string; note: string };
export type CardRow = { label: string; value: string; stars: number | null; line: string };

export type FortuneCardModel = {
  tier: CardTier;
  tierName: string;
  title: string;
  owner: string | null;
  date: string;
  score: string;
  grade: string;
  agreement: string;
  summary: string;
  /** 최애 한마디 아래에 적는 이름(기획 04-1 공유 카드: 따옴표 + 이름). */
  speaker: string;
  avatar: string;
  /** 사주(오늘 일진의 띠) · 별자리(내 별자리) · 타로(뽑은 카드) 순서. */
  picks: readonly [CardPick, CardPick, CardPick];
  rows: readonly CardRow[];
  stats: readonly { label: string; value: number }[];
  lucky: { swatch: string; text: string };
};

/** 저장하는 카드는 나중에 다시 보므로 해까지 적는다. */
function cardDate(day: string, locale: string) {
  const date = new Date(day);
  // 일부 브라우저 ICU 는 몽골어를 기기 언어로 바꾼다(tarotDateLabel 과 같은 까닭).
  if (locale === "mn") return `${date.getUTCFullYear()} оны ${date.getUTCMonth() + 1} сарын ${date.getUTCDate()}`;
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(date);
}

function quoted(text: string, locale: string) {
  const [open, close] = locale === "ja" || locale === "zh-Hant" ? ["「", "」"]
    : locale === "fr" ? ["« ", " »"] : locale === "es" || locale === "ru" ? ["«", "»"] : ["“", "”"];
  return `${open}${text}${close}`;
}

export function fortuneCardModel(data: OverviewResult, copy: typeof catalog, locale: string, character: string, nickname: string | null): FortuneCardModel {
  const { overview: r } = data;
  const { home, readingUi: ui } = copy;
  const language = parseAppLocale(locale);
  const gradeName = (min: number) => [ui.gradeRest, ui.gradeCare, ui.gradeEven, ui.gradeGood, ui.gradePeak][(min - 50) / 10]!;
  const tier = cardTier(r.grade.min);
  const tierName = { normal: home.overviewCardNormal, rare: home.overviewCardRare, epic: home.overviewCardEpic, legend: home.overviewCardLegend }[tier];

  const evidence = r.fortune.evidence;
  const branch = branches.indexOf(evidence.dayPillar.slice(-1) as Branch);
  if (branch < 0) throw new RangeError("Unknown day branch");
  const dayName = (home as unknown as Record<string, string>)[`overviewCardDay${branch + 1}`]!;
  // 합·충·형은 13개 언어 낱말이 있어 일진에 함께 적는다.
  const tie = relationKinds.find(kind => kind === evidence.relation);
  const terms = language === "ko" ? null : sajuTerms(language);
  const pillar = [pillarLabel(evidence.dayPillar, language), tie && (terms ? terms.relation(tie) : tie)].filter(Boolean).join(" · ");

  const reason = r.star.reasons[0];
  const starBasis = reason && reasonView(reason, () => null, data.day, undefined, language);
  const [serverTitle, serverKeyword] = data.cardName.split(" · ");
  const local = localizedTarot(r.tarot.card, language);
  const cardTitle = local?.name ?? serverTitle!;
  const cardKeyword = local?.keyword ?? serverKeyword;
  const way = r.tarot.reversed ? ui.reversed : ui.upright;
  const tarotRating = r.tarot.rating === "good" ? ui.gradeGood : r.tarot.rating === "neutral" ? ui.gradeEven : ui.gradeCare;
  const extreme = extremeFields(r.fortune.fields);
  const areaKey = { fandom: "fortuneAreaFandom", people: "fortuneAreaPeople", work: "fortuneAreaWork", rest: "fortuneAreaRest", love: "fortuneAreaLove", money: "fortuneAreaMoney" } as const;
  const overallStars = ui.overallStars.replace("{count}", String(r.star.stars.overall));

  const luck = r.fortune.luck;
  const hours = luck.luckyHour ? `${ui.luckyTime} ${ui.hourRange.replace("{start}", String(luck.luckyHour.start)).replace("{end}", String(luck.luckyHour.end))}` : null;

  return {
    tier,
    tierName,
    title: home.fortune,
    owner: nickname ? home.overviewCardOwner.replace("{name}", nickname) : null,
    date: cardDate(data.day, locale),
    score: new Intl.NumberFormat(locale).format(r.score),
    grade: gradeName(r.grade.min),
    agreement: home.overviewAgreement.replace("{count}", String(r.agreement)),
    summary: quoted(data.summary, language),
    speaker: tarotCharacter(isTarotCharacter(character) ? character : "changha", locale).name,
    // 저장 카드는 밖으로 나갈 수 있어 실제 사진이 아니라 오늘의 운세 도사 차림 그림(K-9eca39)의 얼굴을 쓴다.
    avatar: faceArt(character),
    picks: [
      { label: home.overviewCardSaju, art: dayArt(branch), rotate: false, name: dayName, note: pillar },
      { label: home.overviewCardStar, art: signArt(data.sunSigns[0]!), rotate: false,
        name: signList(data.sunSigns, sign => starSignName(language, sign, "full"), language), note: home.overviewCardMySign },
      { label: home.overviewCardTarot, art: tarotFace(r.tarot.card), rotate: r.tarot.reversed, name: cardTitle, note: way },
    ],
    // 표 한 줄: 항목 · 오늘 값 · 그날 계산 값에서 온 한 줄. 누구에게나 맞는 성격 문장은 쓰지 않는다.
    rows: [
      { label: home.overviewCardSaju, value: String(r.fortune.score), stars: null,
        line: extreme ? ui.fortuneBest.replace("{field}", ui[areaKey[extreme.highest]]) : gradeName(r.fortune.grade.min) },
      { label: home.overviewCardStar, value: overallStars, stars: r.star.stars.overall,
        line: starBasis?.tone ?? starBasis?.title ?? overallStars },
      { label: home.overviewCardTarot, value: tarotRating, stars: null,
        line: [cardKeyword, way].filter(Boolean).join(" · ") },
    ],
    stats: (["love", "money", "work", "people"] as const).map(key => ({ label: ui[`star_${key}`], value: r.fields[key] })),
    lucky: {
      swatch: swatches[luck.color] ?? "#ffffff",
      text: [ui.luckyColor.replace("{color}", luckValue(luck.color, language)), luckValue(luck.item, language),
        luckValue(luck.direction, language), hours].filter(Boolean).join(" · "),
    },
  };
}

/** 화면의 카드 그림을 글로 읽는 대체 글. 카드에 적힌 순서 그대로다. */
export function fortuneCardAlt(card: FortuneCardModel) {
  return [
    card.title, card.owner, card.date,
    `${card.score} · ${card.grade} · ${card.tierName}`, card.agreement, `${card.summary} ${card.speaker}`,
    ...card.picks.map(pick => `${pick.label}: ${pick.name}, ${pick.note}`),
    ...card.rows.map(row => `${row.label}: ${row.value}. ${row.line}`),
    card.stats.map(stat => `${stat.label} ${stat.value}`).join(", "),
    card.lucky.text,
  ].filter(Boolean).join("\n");
}
