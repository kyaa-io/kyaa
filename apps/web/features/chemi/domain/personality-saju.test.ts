import { calculateFourPillars } from "manseryeok";
import { describe, expect, it } from "vitest";
import { sajuPersonality, sameLetterCount, type SajuChartLike } from "./personality-saju";

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
function chartOf(year: number, month: number, day: number, hour: number | null): SajuChartLike {
  const c = calculateFourPillars({ year, month, day, hour: hour ?? 12, minute: 0, dayBoundary: "jasi", trueSolarTime: { longitude: 126.978, applyEquationOfTime: false, applyHistoricalDst: true } } as never);
  return { pillars: { year: c.year, month: c.month, day: c.day, hour: hour == null ? null : c.hour }, timeKnown: hour != null } as SajuChartLike;
}

describe("saju personality (bonus)", () => {
  const rand = rng(7);
  const sample = Array.from({ length: 1500 }, () => sajuPersonality(chartOf(1985 + Math.floor(rand() * 26), 1 + Math.floor(rand() * 12), 1 + Math.floor(rand() * 28), null)));

  it("keeps each axis near 50:50 on a fresh sample", () => {
    for (let axis = 0; axis < 4; axis += 1) {
      const first = sample.filter((row) => row.type[axis] === ["E", "S", "T", "J"][axis]).length / sample.length;
      expect(first, `axis ${axis}`).toBeGreaterThan(0.43);
      expect(first, `axis ${axis}`).toBeLessThan(0.57);
    }
  });

  it("spreads over all 16 types without a dominant one", () => {
    const counts = new Map<string, number>();
    for (const row of sample) counts.set(row.type, (counts.get(row.type) ?? 0) + 1);
    expect(counts.size).toBe(16);
    expect(Math.max(...counts.values()) / Math.min(...counts.values())).toBeLessThan(2.6);
  });

  it("is deterministic and returns two near types that differ by one letter", () => {
    const a = sajuPersonality(chartOf(1998, 4, 20, null));
    expect(sajuPersonality(chartOf(1998, 4, 20, null))).toEqual(a);
    expect(a.near).toHaveLength(2);
    for (const near of a.near) expect(sameLetterCount(a.type, near)).toBe(3);
    expect(a.tilts).toHaveLength(4);
  });

  it("counts matching letters by position", () => {
    expect(sameLetterCount("INTP", "ENFJ")).toBe(1);
    expect(sameLetterCount("INTP", "INTP")).toBe(4);
  });
});
