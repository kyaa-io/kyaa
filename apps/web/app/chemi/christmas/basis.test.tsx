import { describe, expect, it } from "vitest";
import { branchHanja, branchLetters, stemHanja, stemLetters } from "./basis";
import { branchHanja as chartBranchHanja, branches, stemHanja as chartStemHanja, stems } from "../saju/chart";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

describe("사주 근거 한자 표", () => {
  it("사주 계산표와 같은 글자를 쓴다", () => {
    expect([...stemLetters]).toEqual([...stems]);
    expect([...branchLetters]).toEqual([...branches]);
    expect([...stemLetters].map((letter, index) => stemHanja[index])).toEqual(stems.map(stem => chartStemHanja[stem]));
    expect([...branchLetters].map((letter, index) => branchHanja[index])).toEqual(branches.map(branch => chartBranchHanja[branch]));
  });
});

describe("크리스마스 사주 근거 문구", () => {
  const root = join(__dirname, "../../../features/chemi/i18n/locales");
  const keys = ["datesLabel", "nextMonth", "basis", "basisDay", "basisDayPlain", "basisPillars", "basisMe", "relations"];
  const relations = ["육합", "충", "삼합", "반합", "형", "해", "원진", "복음"];
  it.each(readdirSync(root))("%s 에 13개 언어 공통 문구가 모두 있다", (locale) => {
    const { christmas } = JSON.parse(readFileSync(join(root, locale, "chemi.json"), "utf8"));
    for (const key of keys) expect(christmas[key], key).toBeTruthy();
    expect(Object.keys(christmas.relations)).toEqual(relations);
    expect(Object.values(christmas.relations).every(word => typeof word === "string" && word.length > 0)).toBe(true);
    expect(christmas.basisPillars).toHaveLength(4);
    expect(christmas.nextMonth).toContain("{month}");
    expect(christmas.basisDay).toContain("{relation}");
    for (const key of ["basisDay", "basisDayPlain"]) for (const slot of ["{date}", "{pillar}"]) expect(christmas[key]).toContain(slot);
  });
  it("13개 언어 폴더가 있다", () => expect(readdirSync(root)).toHaveLength(13));
});
