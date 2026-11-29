import { describe, expect, it } from "vitest";
import { chartOrder, creatorTypes, matchLevel, matchPair, matchShape, matchShapes, personalityCreators, personalityTypes } from "./personality-match";
import { parsePersonalityType, personalityQuizProgress, personalityQuizStrengths, type QuizAnswer } from "./personality-quiz";

describe("personality match shapes", () => {
  for (const creator of personalityCreators) {
    it(`${creator}: 16 fan types fall into 8 shapes, two each`, () => {
      const count = new Map<string, string[]>();
      for (const fan of personalityTypes) {
        const shape = matchShape(fan, creatorTypes[creator]);
        count.set(shape, [...(count.get(shape) ?? []), fan]);
      }
      expect([...count.keys()].sort()).toEqual([...matchShapes]);
      for (const fans of count.values()) {
        expect(fans).toHaveLength(2);
        // 같은 모양의 두 유형은 첫 글자(E/I)만 다르다.
        expect(fans[0].slice(1)).toBe(fans[1].slice(1));
      }
    });
  }

  it("matches the research map for Changha (INTP)", () => {
    const expected = { INTP: "A", ENTP: "A", ISTP: "B", ESTP: "B", INTJ: "C", ENTJ: "C", ISTJ: "D", ESTJ: "D", INFP: "E", ENFP: "E", ISFP: "F", ESFP: "F", ISFJ: "G", ESFJ: "G", INFJ: "H", ENFJ: "H" };
    for (const [fan, shape] of Object.entries(expected)) expect(matchShape(fan, "INTP"), fan).toBe(shape);
  });

  it("matches the research map for Yuna (INFJ)", () => {
    const expected = { INFJ: "A", ENFJ: "A", ISFJ: "B", ESFJ: "B", INFP: "C", ENFP: "C", ISFP: "D", ESFP: "D", INTJ: "E", ENTJ: "E", ISTJ: "F", ESTJ: "F", ISTP: "G", ESTP: "G", INTP: "H", ENTP: "H" };
    for (const [fan, shape] of Object.entries(expected)) expect(matchShape(fan, "INFJ"), fan).toBe(shape);
  });

  it("normalizes pasted input before matching", () => {
    expect(matchPair(" enfp-a ", "changha")).toMatchObject({ fan: "ENFP", shape: "E", fanFirst: "E", creatorFirst: "I" });
    expect(matchPair("XXXX", "changha")).toBeNull();
  });
});

describe("personality quiz", () => {
  it("parses direct input", () => {
    expect(parsePersonalityType("intp")).toBe("INTP");
    expect(parsePersonalityType("INTP-A")).toBe("INTP");
    expect(parsePersonalityType("INTX")).toBeNull();
  });
  it("finishes every 8-answer direction combination within 12 questions", () => {
    for (let mask = 0; mask < 256; mask += 1) {
      const answers: QuizAnswer[] = [];
      let state = personalityQuizProgress(answers);
      while (state.question !== null) {
        const bit = answers.length < 8 ? (mask >> answers.length) & 1 : 0;
        answers.push(bit ? 1 : -1);
        expect(answers.length).toBeLessThanOrEqual(12);
        state = personalityQuizProgress(answers);
      }
      expect(state.type).toMatch(/^[EI][SN][TF][JP]$/);
    }
  });
});

describe("personality quiz strengths", () => {
  it("separates clear, normal and slight letters", () => {
    // 글자 네 개: E 확실(−2,−2), S 보통(−1,−1), T 살짝(−1,+1 → 한 문항 더 −1), J 확실(+2,+2)
    const answers: QuizAnswer[] = [-2, -1, -1, 2, -2, -1, 1, 2, -1];
    expect(personalityQuizProgress(answers)).toEqual({ question: null, type: "ESTP" });
    expect(personalityQuizStrengths(answers)).toEqual(["clear", "normal", "slight", "clear"]);
  });
});

describe("compatibility chart levels", () => {
  it("is symmetric and gives every type exactly four cells per level in its row", () => {
    expect(chartOrder).toHaveLength(16);
    expect([...chartOrder].sort()).toEqual([...personalityTypes].sort());
    for (const row of chartOrder) {
      const counts = [0, 0, 0, 0, 0];
      for (const column of chartOrder) {
        expect(matchLevel(row, column)).toBe(matchLevel(column, row));
        counts[matchLevel(row, column)] += 1;
      }
      expect(counts.slice(1)).toEqual([4, 4, 4, 4]);
    }
  });

  it("follows the result shapes: same tools talk easily, a filled blank completes", () => {
    expect(matchLevel("INTP", "INTP")).toBe(3);
    expect(matchLevel("INTP", "ISFJ")).toBe(4);
    expect(matchLevel("INTP", "ISFP")).toBe(1);
  });
});
