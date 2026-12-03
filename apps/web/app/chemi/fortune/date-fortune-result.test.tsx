import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { tenGods } from "../saju/chart";
import { DateFortuneResult } from "./date-fortune-result";
import { fortuneBasis, fortuneFlow, type FortuneEvidence } from "./depth";
import { selectedDayWording } from "./date-wording";
import { fortuneAvoidTip, fortuneFieldTip, localizedAvoidTip } from "./more";
import type { FortuneReading } from "./reading";

afterEach(cleanup);

type Result = Extract<FortuneReading["result"], { locked: false }>;
const evidence: FortuneEvidence = {
  dayPillar: "임자", yearPillar: "병오", relation: "충", stage: "태", tenGod: "정관", useful: "목", timeBasis: "시주 포함",
};
const fieldsOf = (lowest: "work" | "money" | "love" | "rest" | "people") => ({
  fandom: 80, work: 80, money: 80, love: 80, rest: 80, people: 80, [lowest]: 55,
});
const sample = (score: number, grade: string, lowest: "work" | "money" | "love" | "rest" | "people") => ({
  locked: false,
  score,
  grade: { name: grade },
  fields: fieldsOf(lowest),
  luck: { luckyHour: { start: 19, end: 21 }, restHour: { start: 17, end: 19 }, color: "검정", number: 1 },
  evidence,
}) as unknown as Result;

const voices = ["changha", "elina", "yuna", "dosa", "plain"] as const;
const avoidFields = ["work", "money", "love", "rest", "people"] as const;
const grades = ["쉬어 가는 날", "조심하면 괜찮은 날", "무난한 날", "좋은 날", "아주 좋은 날"];
const relations = ["육합", "삼합", "반합", "충", "형", "해", "원진", "복음", "없음"];
const today = /오늘|내일/;

describe("다른 날짜 운세 결과 문구", () => {
  it("'안 할 것'은 분야마다 피할 행동을 말하고 모든 말투가 서로 다르다", () => {
    const seen = new Set<string>();
    for (const voice of ["changha", "elina", "yuna", "dosa"] as const)
      for (const field of avoidFields) {
        const line = fortuneAvoidTip(field, voice);
        expect(line, `${voice} ${field}`).toMatch(/마|말아|삼가|피해|참아/);
        expect(line, `${voice} ${field}`).not.toMatch(today);
        expect(line, `${voice} ${field}`).not.toContain("여유");
        expect(line, `${voice} ${field}`).not.toMatch(/결제|가격|환불|이용권|[0-9,]+원/);
        expect(seen.has(line)).toBe(false);
        seen.add(line);
      }
    expect(seen.size).toBe(20);
    expect(fortuneAvoidTip("money", "plain")).toBe(fortuneAvoidTip("money", "elina"));
  });

  it("한국어 풀이의 '오늘'·'내일'은 모든 말투·등급·십신·관계에서 그날 기준 말로 바뀐다", () => {
    expect(selectedDayWording("하고 싶던 거 오늘 꺼내. 오늘이 내 사주와 같은 글자라 내일 봐도 돼.")).toBe(
      "하고 싶던 거 이날 꺼내. 이날이 내 사주와 같은 글자라 다음 날 봐도 돼.",
    );
    for (const voice of voices) {
      const spoken = voice === "plain" ? undefined : voice;
      for (const grade of grades)
        for (const tenGod of tenGods)
          for (const relation of relations) {
            const flow = selectedDayWording(fortuneFlow(grade, { ...evidence, tenGod, relation, voice: spoken }));
            expect(flow, `${voice} ${grade} ${tenGod} ${relation}`).not.toMatch(today);
          }
      for (const field of ["fandom", ...avoidFields] as const)
        for (const score of [55, 70, 90])
          expect(selectedDayWording(fortuneFieldTip(field, score, voice)), `${voice} ${field} ${score}`).not.toMatch(today);
    }
    for (const row of fortuneBasis(evidence)) expect(selectedDayWording(row.plain)).not.toMatch(today);
  });

  it("화면에는 가장 낮은 분야의 피할 행동이 나오고 '오늘'은 나오지 않는다", () => {
    for (const voice of ["changha", "elina", "yuna", "dosa"] as const) {
      const view = render(<DateFortuneResult result={sample(96, "아주 좋은 날", "people")} date="2026-12-04" character={voice} locale="ko" />);
      expect(view.container).toHaveTextContent(`안 할 것 · 사람${fortuneAvoidTip("people", voice)}`);
      expect(view.container).toHaveTextContent("2026년 12월 4일은 아주 좋은 날이에요");
      expect(view.container.textContent, voice).not.toMatch(today);
      view.unmount();
    }
  });

  it("점수가 낮은 날에도 총평·할 것·근거 줄에 '오늘'이 나오지 않는다", () => {
    const low = { ...sample(52, "쉬어 가는 날", "money"), fields: { fandom: 50, work: 50, money: 40, love: 50, rest: 50, people: 50 } } as unknown as Result;
    for (const voice of voices) {
      const view = render(<DateFortuneResult result={low} date="2026-12-04" character={voice} locale="ko" />);
      expect(view.container.textContent, voice).not.toMatch(today);
      view.unmount();
    }
  });

  it("오늘 결과가 쓰는 풀이 표는 바뀌지 않는다", () => {
    expect(fortuneFlow("아주 좋은 날", { ...evidence, voice: "changha" })).toContain("하고 싶던 거 오늘 꺼내.");
  });
});

describe("다른 언어의 '안 할 것'", () => {
  const catalogs = Object.fromEntries(
    APP_LOCALES.map((locale) => [locale, JSON.parse(readFileSync(resolve(__dirname, "../../../features/chemi/i18n/locales", locale, "chemi.json"), "utf8")).readingUi]),
  ) as Record<string, Record<string, string>>;
  it("13개 언어 모두 분야 다섯 줄이 있고, 서로 다르며, 영어 아닌 언어에는 한글이 없다", () => {
    for (const locale of APP_LOCALES) {
      const say = (key: string) => catalogs[locale][key];
      const lines = avoidFields.map((field) => localizedAvoidTip(field, say));
      expect(new Set(lines).size, locale).toBe(5);
      for (const line of lines) {
        expect(line?.length, locale).toBeGreaterThan(10);
        if (locale !== "ko") expect(line, locale).not.toMatch(/[가-힣]/);
      }
    }
  });
});
