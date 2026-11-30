import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  extremeFields,
  fortuneCoordi,
  fortuneFieldTip,
  fortuneOverview,
  fortunePeriodHours,
  localizedCoordi,
  localizedFieldNote,
  localizedFieldTip,
  localizedOverview,
  localizedPeriodHours,
  localizedRankLine,
  type Say,
} from "./more";
import { APP_LOCALES } from "@/i18n/locales";

const catalogs = Object.fromEntries(
  APP_LOCALES.map((locale) => [locale, JSON.parse(readFileSync(resolve(__dirname, "../../../features/chemi/i18n/locales", locale, "chemi.json"), "utf8"))]),
) as Record<string, { readingUi: Record<string, string> }>;

const voices = ["plain", "changha", "elina", "yuna", "dosa"] as const;
const fields = ["fandom", "people", "work", "rest", "love", "money"] as const;
const sample = { fandom: 88, people: 60, work: 70, rest: 83, love: 55, money: 79 };
const luck = { luckyHour: { start: 9, end: 11 }, restHour: { start: 19, end: 21 } };
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

describe("오늘의 운세 구체 풀이(CHEMI-FORTUNE-DEPTH-1128)", () => {
  it("분야 구체 문장은 최애 네 명 × 분야 여섯 × 점수 구간 세 개 모두 있고 서로 다르다", () => {
    const seen = new Set<string>();
    for (const voice of ["changha", "elina", "yuna", "dosa"] as const)
      for (const field of fields)
        for (const score of [55, 70, 90]) {
          const tip = fortuneFieldTip(field, score, voice);
          expect(tip.length).toBeGreaterThan(14);
          expect(tip).not.toMatch(/결제|가격|환불|이용권|하나만|응원|천천히|내 덕이다|[0-9]+월|[0-9,]+원/);
          expect(seen.has(tip)).toBe(false);
          seen.add(tip);
        }
    expect(seen.size).toBe(72);
  });
  it("최애 없이 안내하는 말투는 해요체 표를 쓴다", () => {
    expect(fortuneFieldTip("rest", 90, "plain")).toBe(fortuneFieldTip("rest", 90, "elina"));
  });
  it("총운 뒤 두 줄은 가장 높은 분야와 낮은 분야, 행운 시간을 말하고 점수가 모두 같으면 분야 줄을 뺀다", () => {
    expect(extremeFields(sample)).toEqual({ highest: "fandom", lowest: "love" });
    expect(fortuneOverview(sample, luck, "elina")).toBe(
      "오늘은 덕질이 가장 잘 풀려요. 애정은 힘을 빼고 가도 괜찮아요. 행운의 시간은 9~11시예요. 19~21시에는 쉬어 가요.",
    );
    const flat = { fandom: 70, people: 70, work: 70, rest: 70, love: 70, money: 70 };
    expect(extremeFields(flat)).toBeNull();
    expect(fortuneOverview(flat, { luckyHour: null, restHour: null }, "dosa")).toBe("");
    for (const voice of voices) expect(sentences(fortuneOverview(sample, luck, voice))).toHaveLength(4);
  });
  it("시간대 칸 아래 문장은 행운·쉬는 시간이 그 시간대에 있을 때만 나온다", () => {
    expect(sentences(fortunePeriodHours("morning", luck, "changha"))).toHaveLength(2);
    expect(fortunePeriodHours("morning", luck, "changha")).toContain("행운의 시간 9~11시");
    expect(fortunePeriodHours("afternoon", luck, "changha")).toBe("");
    expect(fortunePeriodHours("night", luck, "dosa")).toContain("쉬어야 할 시각 19~21시");
    for (const voice of voices)
      for (const period of ["morning", "afternoon", "night"] as const)
        expect(fortunePeriodHours(period, { luckyHour: null, restHour: null }, voice)).toBe("");
  });
  it("행운의 코디는 받침에 맞게 을·를을 고르고 모든 소품에서 읽힌다", () => {
    const base = { color: "초록", direction: "동" };
    expect(fortuneCoordi({ ...base, item: "금속 책갈피" }, "changha")).toContain("금속 책갈피를 챙기면");
    expect(fortuneCoordi({ ...base, item: "나무 연필" }, "dosa")).toContain("나무 연필을 곁에 두고");
    expect(fortuneCoordi({ ...base, item: "물병" }, "plain")).toContain("물병을 곁에 두고");
  });
  it("한국어 문장은 어느 말투·분야 조합에서도 채우지 않은 자리표시가 남지 않는다", () => {
    for (const voice of voices) {
      const texts = [
        ...fields.map((field) => fortuneFieldTip(field, 70, voice)),
        fortunePeriodHours("morning", luck, voice),
        fortunePeriodHours("night", luck, voice),
        fortuneOverview(sample, luck, voice),
        fortuneCoordi({ color: "초록", item: "물병", direction: "동" }, voice),
      ];
      for (const text of texts) {
        expect(text, voice).toBeTruthy();
        expect(text, voice).not.toMatch(/\{\w+\}/);
      }
    }
  });
  it("한국어가 아닌 12개 언어 모두 같은 구성(분야 18·분야 첫 문장·시간대·총운·코디)이 실제 문장으로 있다", () => {
    const sayFor = (locale: string): Say => (key, values) => {
      const template = catalogs[locale].readingUi[key];
      expect(template, `${locale}.${key}`).toBeTruthy();
      return Object.entries(values ?? {}).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), template);
    };
    const seenTips = new Set<string>();
    for (const locale of Object.keys(catalogs).filter((code) => code !== "ko")) {
      const say = sayFor(locale);
      for (const field of fields)
        for (const score of [90, 70, 40]) {
          const tip = localizedFieldTip(field, score, say);
          const note = localizedFieldNote(field, score, say);
          expect(tip.length, `${locale} ${field} tip`).toBeGreaterThan(8);
          expect(note.length, `${locale} ${field} note`).toBeGreaterThan(6);
          expect(`${tip}${note}`, locale).not.toMatch(/[가-힣]/);
          if (locale !== "en") expect(tip, `${locale} ${field} ${score}`).not.toBe(localizedFieldTip(field, score, sayFor("en")));
          seenTips.add(`${locale}|${tip}`);
        }
      for (const text of [
        localizedRankLine("highest", say),
        localizedRankLine("lowest", say),
        localizedPeriodHours("morning", luck, say),
        localizedPeriodHours("night", luck, say),
        localizedOverview(sample, luck, say),
        localizedCoordi("A", "B", "C", say),
      ]) {
        expect(text.length, locale).toBeGreaterThan(5);
        expect(text, locale).not.toMatch(/[가-힣]|\{[a-z]+\}/);
      }
      expect(localizedPeriodHours("afternoon", luck, say), locale).toBe("");
      expect(localizedCoordi("A", "B", "C", say), locale).toMatch(/A.*B.*C|C.*A|A.*C.*B/);
    }
    expect(seenTips.size).toBe(12 * 18);
    const english = sayFor("en");
    expect(localizedPeriodHours("morning", luck, english)).toContain("lucky hours, 9:00–11:00");
    expect(localizedOverview(sample, luck, english)).toBe(
      "Your strongest area today: fandom time. Take it easy with: romance. Your lucky hours are 9:00–11:00.",
    );
    expect(localizedCoordi("Green", "Wooden pencil", "East", english)).toBe("Lucky look: Green tones, Wooden pencil nearby, seat facing East.");
  });
});
