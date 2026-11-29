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

function flatten(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, child]) => flatten(child, path ? `${path}.${key}` : key));
  return [];
}

// 언어마다: 금지어(점수·최악·정확도 주장·결제·촬영 비유)와 "비슷하게 시작하는 한마디" 비교 길이, 그 언어 글자가 들어 있는지.
// 4글자 유형 이름·MBTI 낱말·한글은 모든 언어 공통으로 아래 시험이 막는다.
const matchRules: Record<string, { banned: RegExp; prefix: number; script?: RegExp }> = {
  ko: { banned: /촬영|결제|가격|포인트/, prefix: 6, script: /[가-힣]/ },
  en: { banned: /shoot|filming|payment|price/i, prefix: 14 },
  ja: { banned: /最悪|運命の相手|相性スコア|相性点数|精度|正確さ|撮影|決済|価格|ポイント|料金/, prefix: 5, script: /[ぁ-んァ-ヶ一-龠]/ },
  "zh-Hans": { banned: /最差|最糟|天生一对|命中注定|契合度分数|准确|精准|拍摄|付款|支付|价格|积分/, prefix: 5, script: /[一-龠]/ },
  "zh-Hant": { banned: /最差|最糟|天生一對|命中注定|契合度分數|準確|精準|拍攝|付款|支付|價格|點數/, prefix: 5, script: /[一-龠]/ },
  th: { banned: /คู่แท้|คะแนนความเข้ากัน|แม่นยำ|ถ่ายทำ|ชำระเงิน|ราคา|พอยต์/, prefix: 8, script: /[ก-๙]/ },
  vi: { banned: /tệ nhất|định mệnh|điểm tương hợp|điểm hợp|chính xác|quay phim|thanh toán|(^|\s)giá(\s|$)|điểm thưởng/i, prefix: 14 },
  id: { banned: /terburuk|belahan jiwa|skor kecocokan|akurat|akurasi|syuting|pembayaran|harga|\bpoin\b/i, prefix: 14 },
  es: { banned: /alma gemela|puntuaci|precisión|rodaje|\bpago\b|\bprecio\b|\bpeor\b/i, prefix: 14 },
  pt: { banned: /alma gêmea|pontuação|precisão|filmagem|pagamento|\bpreço\b|\bpior\b/i, prefix: 14 },
  fr: { banned: /âme sœur|\bscore\b|précision|tournage|paiement|\bprix\b|\bpire\b/i, prefix: 14 },
  ru: { banned: /худш|родственн|совместимост|точност|съёмк|оплат|(^|[^а-яё])цен[аыу](?![а-яё])|стоимост|баллы|очки/i, prefix: 14, script: /[а-яё]/i },
  mn: { banned: /хамгийн муу|сүнсний хань|(^|[^а-яөү])оноо(?![а-яөү])|нарийвчлал|зураг авалт|төлбөр|(^|\s)үнэ([\s.,!?]|$)/i, prefix: 8, script: /[а-яёөүӨҮ]/i },
};

describe("match sentences in every language", () => {
  const en = pack("en");
  const enStrings = new Map(flatten(en.match));
  for (const locale of APP_LOCALES) {
    const copy = pack(locale);
    const rules = matchRules[locale];
    const pairLines = (creator: (typeof personalityCreators)[number]) => personalityTypes.map((fan) => (copy.match.pairs as Record<string, Record<string, { line: string }>>)[creator][fan].line);
    it(`${locale}: has the same keys as English and no empty text`, () => {
      const own = flatten(copy.match);
      expect(own.map(([path]) => path).sort()).toEqual([...enStrings.keys()].sort());
      for (const [path, text] of own) expect(text.trim(), path).not.toBe("");
    });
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
        if (locale !== "ko") expect(text).not.toMatch(hangul);
      }
    });
    it(`${locale}: each creator line asks back and no two lines of one creator open the same way`, () => {
      for (const creator of personalityCreators) {
        const lines = pairLines(creator);
        for (const line of lines) expect(line.trim()).toMatch(/[?？]$/);
        const openings = lines.map((line) => line.slice(0, rules.prefix));
        expect(new Set(openings).size, `${creator}: ${openings.join(" | ")}`).toBe(lines.length);
      }
    });
    it(`${locale}: avoids the repeated job metaphor, money talk and doom words in the sentences`, () => {
      for (const text of strings(copy.match)) expect(text).not.toMatch(rules.banned);
    });
    if (locale !== "en") {
      it(`${locale}: is not the English text copied over`, () => {
        const own = flatten(copy.match);
        const same = own.filter(([path, text]) => text === enStrings.get(path)).length;
        expect(same / own.length).toBeLessThanOrEqual(0.02);
        if (rules.script) for (const [path, text] of own) expect(text, path).toMatch(rules.script);
      });
    }
  }
  it("covers the three confirmed creator types", () => {
    expect(creatorTypes).toEqual({ changha: "INTP", yuna: "INFJ", elina: "ENFP" });
  });
});
