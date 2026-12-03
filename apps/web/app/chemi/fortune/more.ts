/**
 * 오늘의 운세를 점신 수준으로 구체적으로 풀어 주는 문장 표(CHEMI-FORTUNE-DEPTH-1128).
 * 분야마다 '언제·무엇을' 한 문장, 시간대 칸 아래 행운·쉬는 시간 한 문장, 총운 끝의 가장 좋은·낮은 분야와 행운 시간, 행운의 코디.
 * 모두 서버가 준 점수·행운 값으로만 고르고, 풀이에 없는 날짜·금액·사람은 만들지 않는다.
 * 최애 말투는 depth.ts 와 같다: 창하·유나 반말, 엘리나 해요체(다정하게 말을 건넴), 도사 하오체.
 * 말투 문장은 한국어 화면에만 있어 locales/ko/fortune.json 에 두고, 다른 12개 언어는 chemi.json readingUi 의 fortune* 문장을 쓴다.
 */
import pack from "@/features/chemi/i18n/locales/ko/fortune.json";
import ko from "@/features/chemi/i18n/locales/ko/chemi.json";
import { fillCopy } from "@/features/chemi/ui/frame/birth-copy";
import type { FortuneCharacterId } from "./lines";
import type { FortuneField } from "./depth";
import { band, type Band } from "./result-copy";

type Voice = FortuneCharacterId | "plain";
type Period = "morning" | "afternoon" | "night";
type Hour = { start: number; end: number } | null;
type Fields = Record<FortuneField, number>;

const bandOf = (score: number): Band => band(score);

/** 분야 한 칸의 구체적인 한 문장(언제 무엇을 하면 좋은지). 점수 구간 × 최애 말투. */
const fieldTipTable: Record<FortuneCharacterId, Record<FortuneField, Record<Band, string>>> = pack.fieldTip;

/** 분야 칸의 구체적인 한 문장. 최애 없이 안내하는 말투(plain)는 해요체인 엘리나 표를 쓴다. */
export function fortuneFieldTip(field: FortuneField, score: number, voice: Voice) {
  return fieldTipTable[voice === "plain" ? "elina" : voice][field][bandOf(score)];
}

/** 가장 낮은 분야에서 피할 행동 한 줄. 다른 날짜 결과의 '안 할 것'에 쓴다. 분야 5개 × 최애 말투 4개, 안내 말투(plain)는 해요체인 엘리나 표를 쓴다. */
export type AvoidField = Exclude<FortuneField, "fandom">;
const avoidTipTable: Record<FortuneCharacterId, Record<AvoidField, string>> = pack.avoidTip;

export function fortuneAvoidTip(field: AvoidField, voice: Voice) {
  return avoidTipTable[voice === "plain" ? "elina" : voice][field];
}

export const periodRanges: Record<Period, [number, number]> = { morning: [5, 11], afternoon: [11, 17], night: [17, 23] };
const inPeriod = (period: Period, hour: Hour) =>
  Boolean(hour) && hour!.start >= periodRanges[period][0] && hour!.start < periodRanges[period][1];

const hourNote: Record<FortuneCharacterId, { lucky: string; rest: string }> = pack.hourNote;
const hourRange = (hour: NonNullable<Hour>) => fillCopy(ko.readingUi.hourRange, { start: hour.start, end: hour.end });

/** 시간대 칸 아래 한 문장: 행운·쉬는 시간이 그 시간대 안에 있을 때만 나온다. 시간대 한마디(daypart-copy)는 따로 있다. */
export function fortunePeriodHours(period: Period, luck: { luckyHour: Hour; restHour: Hour }, voice: Voice) {
  const speaker = voice === "plain" ? "elina" : voice;
  const lines: string[] = [];
  if (inPeriod(period, luck.luckyHour)) lines.push(fillCopy(hourNote[speaker].lucky, { range: hourRange(luck.luckyHour!) }));
  if (inPeriod(period, luck.restHour)) lines.push(fillCopy(hourNote[speaker].rest, { range: hourRange(luck.restHour!) }));
  return lines.join(" ");
}

const fieldNames: Record<FortuneField, string> = pack.fieldName;
const fieldOrder: readonly FortuneField[] = ["people", "work", "rest", "love", "money"];

/** 다섯 분야 중 가장 높은·낮은 분야(점수가 같으면 앞 분야). 모두 같으면 null. */
export function extremeFields(fields: Fields) {
  const highest = fieldOrder.reduce((a, b) => (fields[b] > fields[a] ? b : a));
  const lowest = fieldOrder.reduce((a, b) => (fields[b] < fields[a] ? b : a));
  return highest === lowest || fields[highest] === fields[lowest] ? null : { highest, lowest };
}

const bestWorst: Record<Voice, string> = pack.bestWorst;
const luckyHourLine: Record<Voice, string> = pack.luckyHour;
const restHourLine: Record<Voice, string> = pack.restHour;

/** 총운 끝에 덧붙이는 두 줄: 가장 높은·낮은 분야, 행운의 시간(쉬는 시간이 있으면 함께). */
export function fortuneOverview(fields: Fields, luck: { luckyHour: Hour; restHour: Hour }, voice: Voice) {
  const extreme = extremeFields(fields);
  const lines: string[] = [];
  if (extreme)
    lines.push(fillCopy(bestWorst[voice], { best: fieldNames[extreme.highest], worst: fieldNames[extreme.lowest] }));
  if (luck.luckyHour) {
    lines.push(fillCopy(luckyHourLine[voice], { range: hourRange(luck.luckyHour) }));
    if (luck.restHour) lines.push(fillCopy(restHourLine[voice], { range: hourRange(luck.restHour) }));
  }
  return lines.join(" ");
}

/** 받침 있는 말 뒤의 을/를. */
const object = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const { afterVowel, afterConsonant } = pack.objectParticle;
  return `${word}${code >= 0 && code <= 11171 && code % 28 === 0 ? afterVowel : afterConsonant}`;
};
const coordi: Record<Voice, string> = pack.coordi;

/** 행운의 코디 한 단락: 오늘의 색·소품·방향을 한 문장으로 묶는다. 값은 서버가 준 한국어 낱말. */
export function fortuneCoordi(luck: { color: string; item: string; direction: string }, voice: Voice) {
  return fillCopy(coordi[voice], { color: luck.color, itemObject: object(luck.item), direction: luck.direction });
}

/** 한국어가 아닌 언어: 12개 언어 사전(readingUi)의 같은 구성 문장을 쓴다. 최애 말투 없이 같은 뜻을 안내한다. */
export type Say = (key: string, values?: Record<string, string | number>) => string;

const areaWord: Record<FortuneField, string> = { fandom: "Fandom", people: "People", work: "Work", rest: "Rest", love: "Love", money: "Money" };
const bandWord: Record<Band, string> = { high: "High", mid: "Mid", low: "Low" };

export function localizedFieldTip(field: FortuneField, score: number, say: Say) {
  return say(`fortuneTip${areaWord[field]}${bandWord[bandOf(score)]}`);
}

/** 분야 칸 첫 문장. 덕질의 높음·낮음은 이전부터 있던 fieldFandomHigh·fieldFandomLow 를 그대로 쓴다. */
export function localizedFieldNote(field: FortuneField, score: number, say: Say) {
  const level = bandOf(score);
  if (field === "fandom" && level !== "mid") return say(level === "high" ? "fieldFandomHigh" : "fieldFandomLow");
  return say(`fortuneNote${areaWord[field]}${bandWord[level]}`);
}

export const localizedAvoidTip = (field: AvoidField, say: Say) => say(`fortuneAvoid${areaWord[field]}`);

export const localizedRankLine = (rank: "highest" | "lowest", say: Say) => say(rank === "highest" ? "fortuneRankHigh" : "fortuneRankLow");

const localizedRange = (hour: NonNullable<Hour>, say: Say) => say("hourRange", { start: hour.start, end: hour.end });

export function localizedPeriodHours(period: Period, luck: { luckyHour: Hour; restHour: Hour }, say: Say) {
  const lines: string[] = [];
  if (inPeriod(period, luck.luckyHour)) lines.push(say("fortuneHoursLucky", { range: localizedRange(luck.luckyHour!, say) }));
  if (inPeriod(period, luck.restHour)) lines.push(say("fortuneHoursRest", { range: localizedRange(luck.restHour!, say) }));
  return lines.join(" ");
}

export function localizedOverview(fields: Fields, luck: { luckyHour: Hour; restHour: Hour }, say: Say) {
  const extreme = extremeFields(fields);
  const lines: string[] = [];
  if (extreme) {
    lines.push(say("fortuneBest", { field: say(`fortuneArea${areaWord[extreme.highest]}`) }));
    lines.push(say("fortuneWorst", { field: say(`fortuneArea${areaWord[extreme.lowest]}`) }));
  }
  if (luck.luckyHour) lines.push(say("fortuneLuckyHours", { range: localizedRange(luck.luckyHour, say) }));
  return lines.join(" ");
}

/** 행운의 코디 한 줄. 색·소품·방향은 호출하는 쪽에서 그 언어 낱말로 바꿔 넘긴다. */
export const localizedCoordi = (color: string, item: string, direction: string, say: Say) => say("fortuneCoordi", { color, item, direction });
