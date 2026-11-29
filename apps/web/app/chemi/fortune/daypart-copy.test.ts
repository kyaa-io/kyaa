import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { DAYPARTS } from "@/features/chemi/ui/result/daypart-note";
import { daypartKey, daypartLine, koreanDaypartLines } from "./daypart-copy";

const scores = { high: 90, mid: 70, low: 40 } as const;
const voices = ["changha", "yuna", "elina", "dosa"] as const;
const all = (character: (typeof voices)[number]) =>
  DAYPARTS.flatMap((period) => Object.values(scores).map((score) => daypartLine(period, score, character)));

const sentences = (text: string) => text.split(/(?<=[.?!])\s+/u).filter(Boolean);
const normalize = (line: string) => line.replace(/[^\p{L}]+/gu, "");
const repeated = [/하나만/u, /응원/u, /천천히/u, /내 덕이다/u, /(?:촬영|노래|화장)으로 치면/u];
const money = /돈|결제|가격|환불|한도|포인트|구매/u;

it.each(voices)("%s 한마디는 36개 중 9개가 모두 다른 문장이고 2~3문장이다", (character) => {
  const lines = all(character);
  expect(lines).toHaveLength(9);
  for (const line of lines) {
    expect(sentences(line).length, line).toBeGreaterThanOrEqual(2);
    expect(sentences(line).length, line).toBeLessThanOrEqual(3);
    expect(line).not.toMatch(money);
    for (const phrase of repeated) expect(line).not.toMatch(phrase);
  }
  expect(new Set(lines.map(normalize)).size).toBe(9);
  // 같은 틀 반복 금지: 한 말투 안에서 첫 문장 시작 세 글자가 겹치지 않는다.
  const openers = lines.map((line) => normalize(sentences(line)[0]!).slice(0, 3));
  expect(new Set(openers).size).toBe(9);
});

it("네 말투의 36문장이 서로 한 줄도 겹치지 않고, 말투 끝맺음을 지킨다", () => {
  const every = voices.flatMap((character) => all(character));
  expect(new Set(every.map(normalize)).size).toBe(36);
  const ends = (character: (typeof voices)[number]) => all(character).flatMap(sentences).map((sentence) => sentence.replace(/[.?!'"]+$/u, ""));
  for (const end of [...ends("changha"), ...ends("yuna")]) expect(end, end).not.toMatch(/(?:요|습니다|니다|소|오|리다|시오)$/u);
  for (const end of ends("elina")) expect(end, end).not.toMatch(/(?:습니다|니다|소|오|리다|시오)$/u);
  for (const end of ends("dosa")) expect(end, end).toMatch(/(?:소|오|리다|시오|이오|요오)$/u);
});

it("엘리나 문장은 한국어 사전이 원본이다", () => {
  const ko = JSON.parse(readFileSync(resolve(__dirname, "../../../features/chemi/i18n/locales/ko/chemi.json"), "utf8"));
  for (const period of DAYPARTS) for (const score of Object.values(scores)) expect(daypartLine(period, score, "elina")).toBe(ko.readingUi[daypartKey(period, score)]);
  expect(Object.keys(koreanDaypartLines)).toEqual(["changha", "yuna", "dosa"]);
});

it.each([...APP_LOCALES])("%s 사전에 시간대 한마디 9개가 모두 있고 2문장 안팎이다", (locale) => {
  const catalog = JSON.parse(readFileSync(resolve(__dirname, "../../../features/chemi/i18n/locales", locale, "chemi.json"), "utf8"));
  const lines = DAYPARTS.flatMap((period) => Object.values(scores).map((score) => catalog.readingUi[daypartKey(period, score)] as string));
  for (const line of lines) {
    expect(line?.trim(), `${locale}`).toBeTruthy();
    if (locale !== "ko") expect(line).not.toMatch(/[가-힣]/u);
    expect(line.length).toBeLessThan(170);
  }
  expect(new Set(lines).size).toBe(9);
});
