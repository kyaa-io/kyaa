import { expect, it, vi } from "vitest";
import { newYearReading } from "./index";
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
