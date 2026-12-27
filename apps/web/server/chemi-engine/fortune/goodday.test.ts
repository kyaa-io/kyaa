import { expect, it, vi } from "vitest";
import { findGoodDays } from "./goodday";
import { computeDailyFortune } from "./index";

vi.mock("server-only", () => ({}));
const p = (heavenlyStem: string, earthlyBranch: string) => ({ heavenlyStem, earthlyBranch });
const chart = { pillars: { day: p("갑", "자"), year: p("을", "해"), month: p("신", "사"), hour: p("정", "미") }, gender: "female" as const };

it("ranks the purpose score over thirty days from tomorrow, ties by total then date", () => {
  const found = findGoodDays(chart, "2026-12-27", "fandom")!;
  expect(found.from).toBe("2026-12-28");
  expect(found.to).toBe("2027-01-26");
  expect(found.days).toHaveLength(3);
  const all = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10);
    const f = computeDailyFortune(chart, day);
    if (f.locked) throw Error();
    return { day, score: f.fields.fandom, total: f.score };
  }).sort((a, b) => b.score - a.score || b.total - a.total || a.day.localeCompare(b.day));
  expect(found.days).toEqual(all.slice(0, 3));
});

it("returns null when the chart cannot give a daily fortune", () => {
  expect(findGoodDays({ pillars: { ...chart.pillars, month: null } }, "2026-12-27", "love")).toBeNull();
});
