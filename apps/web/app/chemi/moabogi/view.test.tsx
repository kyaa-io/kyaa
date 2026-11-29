import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { OverviewView, type OverviewState } from "./view";

const locales = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "fr", "id", "mn", "pt", "ru", "th", "vi"] as const;
const result = {
  state: "result", day: "2026-11-30", summary: "Good flow.", cardName: "Page of Cups · Kind news",
  overview: {
    score: 60, grade: { min: 70, max: 79, name: "무난한 날" }, signals: [false, true, true], agreement: 2,
    fields: { love: 26, money: 51, work: 35, people: 58 },
    fortune: {
      score: 65, grade: { min: 60, max: 69, name: "조심하면 괜찮은 날" },
      fields: { love: 60, money: 70, work: 66, rest: 55, people: 72, fandom: 61 },
      periods: { morning: 58, afternoon: 72, night: 80 },
      luck: { color: "검정", number: 1, direction: "북", item: "물병", luckyHour: { start: 19, end: 21 }, restHour: null },
      evidence: { dayPillar: "정미", relation: "반합", stage: "장생", tenGod: "비견" },
    },
    star: { stars: { overall: 4 }, reasons: [{ body: "Saturn", target: "Mercury", angle: 90, hour: 15, applying: true, score: 2, exitDate: "2026-12-20" }] },
    tarot: { card: 8, reversed: false, rating: "good" },
  },
} as unknown as OverviewState;

for (const locale of locales) {
  it(`${locale}: 오른쪽 칸에 원형 지수 4개·시간대 흐름·행운색·키워드가 있고 빈 자리표시가 없다`, async () => {
    const { default: catalog } = await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`);
    const view = render(<OverviewView data={result as Exclude<OverviewState, { state: "draw" }>} copy={catalog} locale={locale} character="changha" retry={() => {}} login={() => {}} />);
    const aside = view.container.querySelector("aside")!;
    expect(aside.querySelectorAll("li[data-top]")).toHaveLength(1);
    expect(aside.querySelectorAll("circle")).toHaveLength(8);
    expect(aside.textContent).toMatch(/80/);
    expect(aside.querySelectorAll("ul")).toHaveLength(2);
    // 점술 줄마다 핵심 근거 한 줄(이름·값·근거 세 줄).
    const rows = view.container.querySelectorAll("nav a");
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.querySelectorAll("p,span > *").length).toBeGreaterThanOrEqual(3);
    // 운세·별자리 줄은 근거 → 행동 두 줄(이름·값·근거·행동 = 4줄), 사주·타로는 근거까지(3줄).
    expect([...rows].map((row) => row.querySelector("span span span")!.children.length)).toEqual([4, 3, 4, 3]);
    expect(view.container.textContent).not.toMatch(/[{}]|undefined|null/);
    if (locale !== "ko") expect(view.container.textContent).not.toMatch(/[가-힣]/);
  });
}

it("점술 줄의 근거·행동은 그날 값에서만 나와 생일이 다르면 달라진다(누구에게나 맞는 문장 금지)", async () => {
  const { default: catalog } = await import("@/features/chemi/i18n/locales/ko/chemi.json");
  const other = structuredClone(result) as { overview: { fortune: { fields: Record<string, number>; evidence: Record<string, string> }; star: { reasons: Record<string, unknown>[] } } };
  other.overview.fortune.fields = { love: 80, money: 55, work: 58, rest: 52, people: 60, fandom: 51 };
  other.overview.fortune.evidence.stage = "제왕";
  other.overview.star.reasons[0] = { body: "Venus", target: "Sun", angle: 120, hour: 9, applying: true, score: 3, exitDate: "2026-12-05" };
  const text = (data: unknown) => {
    const view = render(<OverviewView data={data as Exclude<OverviewState, { state: "draw" }>} copy={catalog} locale="ko" character="changha" retry={() => {}} login={() => {}} />);
    const rows = [...view.container.querySelectorAll("nav a")].map((row) => [...row.querySelector("span span span")!.children].slice(2).map((p) => p.textContent));
    view.unmount();
    return rows;
  };
  const a = text(result);
  const b = text(other);
  for (let row = 0; row < 3; row++) expect(a[row]).not.toEqual(b[row]);
});
