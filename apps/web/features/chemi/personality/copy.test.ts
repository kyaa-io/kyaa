import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { creatorTypes, matchPair, personalityCreators, personalityTypes } from "@/features/chemi/domain/personality-match";
import { externalTestUrl, matchCards, type PersonalityCopy } from "./copy";

const pack = (locale: string) => JSON.parse(readFileSync(resolve(__dirname, "../i18n/locales", locale, "personality.json"), "utf8")) as PersonalityCopy;
const hangul = /[가-힣]/;
const typeName = /\b[EI][SN][TF][JP]\b/;
const banned = /최악|파국|상극|천생연분|궁합 점수|worst|perfect match|soulmate|%|맞힌|정확도|진짜 성향|accuracy/i;

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

describe("personality copy in every language", () => {
  const en = pack("en");
  for (const locale of APP_LOCALES) {
    it(`${locale}: same keys, 12 questions, no empty text`, () => {
      const copy = pack(locale);
      expect(Object.keys(copy.ui).sort()).toEqual(Object.keys(en.ui).sort());
      expect(copy.quiz).toHaveLength(12);
      for (const text of [...strings(copy.ui), ...strings(copy.quiz)]) expect(text.trim()).not.toBe("");
      expect(copy.quiz.every((q) => q.stem && q.a && q.b)).toBe(true);
    });
    if (locale !== "ko") {
      it(`${locale}: no Korean text and no trademarked name in screen copy`, () => {
        const copy = pack(locale);
        for (const text of [...strings(copy.ui), ...strings(copy.quiz), ...strings(copy.match ?? {})]) {
          expect(text).not.toMatch(hangul);
          expect(text).not.toMatch(/MBTI|Myers/i);
        }
      });
    }
    it(`${locale}: the first-person quiz has no banned claims`, () => {
      for (const text of [...strings(pack(locale).ui), ...strings(pack(locale).quiz)]) expect(text).not.toMatch(banned);
    });
    it(`${locale}: has an external test link`, () => {
      expect(externalTestUrl(locale)).toMatch(/^https:\/\/www\.16personalities\.com\//);
    });
  }
  it("uses the plain name in Korean only", () => {
    expect(pack("ko").ui.title).toContain("MBTI");
    expect(pack("en").ui.title).not.toContain("MBTI");
  });
});

describe("match sentences (ko, en)", () => {
  for (const locale of ["ko", "en"] as const) {
    const copy = pack(locale);
    it(`${locale}: every creator × 16 types has five filled cards`, () => {
      for (const creator of personalityCreators) {
        for (const fan of personalityTypes) {
          const pair = matchPair(fan, creator)!;
          const cards = matchCards(copy.match, pair);
          expect(cards, `${creator} × ${fan}`).not.toBeNull();
          for (const text of [cards!.shapeName, cards!.mine, cards!.creator, cards!.talk, cards!.spice, ...Object.values(cards!.pair)]) expect(text.trim().length).toBeGreaterThan(3);
        }
      }
    });
    it(`${locale}: no scores, labels of doom, 4-letter names or claims of accuracy`, () => {
      for (const text of strings(copy.match)) {
        expect(text).not.toMatch(banned);
        expect(text).not.toMatch(typeName);
        expect(text).not.toMatch(/MBTI/i);
      }
      for (const text of strings(copy.match)) if (locale === "en") expect(text).not.toMatch(hangul);
    });
    it(`${locale}: each creator line asks back and no two lines of one creator open the same way`, () => {
      for (const creator of personalityCreators) {
        const lines = personalityTypes.map((fan) => (copy.match.pairs as Record<string, Record<string, { line: string }>>)[creator][fan].line);
        for (const line of lines) expect(line.trim()).toMatch(/\?$/);
        const openings = lines.map((line) => line.slice(0, locale === "ko" ? 6 : 14));
        expect(new Set(openings).size, `${creator}: ${openings.join(" | ")}`).toBe(lines.length);
      }
    });
    it(`${locale}: avoids the repeated job metaphor and money talk in creator lines`, () => {
      for (const creator of personalityCreators)
        for (const fan of personalityTypes) {
          const { line } = (copy.match.pairs as Record<string, Record<string, { line: string }>>)[creator][fan];
          expect(line).not.toMatch(/촬영|결제|가격|포인트|shoot|filming|payment|price/i);
        }
    });
  }
  it("covers the three confirmed creator types", () => {
    expect(creatorTypes).toEqual({ changha: "INTP", yuna: "INFJ", elina: "ENFP" });
  });
});
