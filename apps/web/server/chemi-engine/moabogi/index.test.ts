import { expect, it, vi } from "vitest";
import { computeDailyFortune } from "../fortune";
import { calculateChart, scoreDay } from "../star";
import { dailyOverview } from "./index";

vi.mock("server-only", () => ({}));

it("combines the day's actual readings and changes only the tarot contribution when reversed", () => {
  const day = "2026-11-28";
  const pillar = { heavenlyStem: "갑", earthlyBranch: "자" };
  const fortune = computeDailyFortune({ pillars: { year: pillar, month: pillar, day: pillar, hour: null } }, day);
  if (fortune.locked) throw Error("Expected an unlocked fortune");
  const natal = calculateChart({instant: new Date("1996-02-10T03:00:00Z"), latitude: 37, longitude: 127, timeKnown: true});
  const star = scoreDay(natal, day);
  const upright = dailyOverview(fortune, star, {card: 15, reversed: false});
  const reversed = dailyOverview(fortune, star, {card: 15, reversed: true});
  expect(reversed.score - upright.score).toBe(20);
  expect(reversed.agreement - upright.agreement).toBe(1);
  expect(reversed.fields).toEqual(upright.fields);
  expect(reversed.fields.work).toBe(Math.round(((fortune.fields.work - 50) / 48 * 100 + (star.stars.work - 1) * 25) / 2));
});
