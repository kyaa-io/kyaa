import { expect, it, vi } from "vitest";
import { newYearReading } from "./index";
import { computeDailyFortune } from "../fortune";
import { newYearAvailable, seasonOpen } from "@/features/chemi/domain/newyear-season";
import { calculateChart } from "../star/chart";
vi.mock("server-only", () => ({}));

it("opens and closes at Seoul midnight", () => {
  expect(["2026-12-25T14:59:59Z", "2026-12-25T15:00:00Z", "2027-02-07T14:59:59Z", "2027-02-07T15:00:00Z"]
    .map(t => seasonOpen(new Date(t)))).toEqual([false, true, true, false]);
  expect(newYearAvailable(false, new Date("2026-11-30T00:00:00Z"))).toBe(false);
  expect(newYearAvailable(true, new Date("2026-11-30T00:00:00Z"))).toBe(true);
});

it("separates monthly themes from the free summary for an unknown birth hour", () => {
  const pillar = { heavenlyStem: "갑", earthlyBranch: "자" } as const;
  const natal = calculateChart({instant: new Date("2000-01-07T03:00:00Z"), timeKnown: false, latitude: 37, longitude: 127});
  const result = newYearReading({pillars: {year: pillar, month: pillar, day: pillar, hour: null},
    timeKnown: false, termBoundary: false, locked: [], lockReason: null, solarTerm: null}, natal);
  if (result.locked) throw new Error("expected a summary");
  expect(result.summary.flow).toHaveLength(12);
  expect(result.details).toHaveLength(12);
  expect(new Set([...result.summary.best, result.summary.gentle]).size).toBe(3);
  expect(result.summary.annual.pillar).toMatchObject({heavenlyStem:"정", earthlyBranch:"미"});
});

it("builds each paid month from that month's own days and pillar", () => {
  const natal = calculateChart({instant: new Date("2000-01-07T03:00:00Z"), timeKnown: false, latitude: 37, longitude: 127});
  const chart = {pillars: {year: {heavenlyStem: "경", earthlyBranch: "진"}, month: {heavenlyStem: "정", earthlyBranch: "축"},
    day: {heavenlyStem: "갑", earthlyBranch: "자"}, hour: null},
    timeKnown: false, termBoundary: false, locked: [], lockReason: null, solarTerm: null} satisfies Parameters<typeof newYearReading>[0];
  const result = newYearReading(chart, natal);
  if (result.locked) throw new Error("expected months");
  expect(result.details.map(d => d.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  // 1월은 입춘 전(병오년 12월 = 신축), 2월은 정미년 첫 달(임인).
  expect([result.details[0]!.pillar, result.details[1]!.pillar]).toEqual([
    { heavenlyStem: "신", earthlyBranch: "축" }, { heavenlyStem: "임", earthlyBranch: "인" }]);
  expect([result.details[0]!.stemGod, result.details[1]!.stemGod]).toEqual(["정관", "편인"]);
  for (const detail of result.details) {
    const scores = Array.from({ length: new Date(Date.UTC(2027, detail.month, 0)).getUTCDate() }, (_, i) => {
      const day = computeDailyFortune(chart, `2027-${String(detail.month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
      if (day.locked) throw new Error("locked day");
      return day;
    });
    const of = (date: string) => scores[Number(date.slice(8)) - 1]!.score;
    expect(detail.bestDay.startsWith(`2027-${String(detail.month).padStart(2, "0")}-`)).toBe(true);
    expect(of(detail.bestDay)).toBe(Math.max(...scores.map(s => s.score)));
    expect(of(detail.gentleDay)).toBe(Math.min(...scores.map(s => s.score)));
    expect(detail.score).toBe(result.summary.flow[detail.month - 1]);
    expect(detail.fields.money).toBe(Math.round(scores.reduce((sum, s) => sum + s.fields.money, 0) / scores.length));
    expect(detail.fields[detail.strongest]).toBeGreaterThanOrEqual(detail.fields[detail.gentle]);
    expect(detail.suggestions).toHaveLength(2);
  }
  // 무료 요약에는 달별 풀이 값이 섞이지 않는다.
  expect(JSON.stringify(result.summary)).not.toMatch(/bestDay|gentleDay|suggestions/);
});
