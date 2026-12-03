import { expect, it, vi } from "vitest";
import { calculateSaju } from "../saju";
import { computeDailyFortune } from "../fortune";
import { calculateChart } from "../star/chart";
import { computeChristmasResult, nextChristmasMonth } from "./index";

vi.mock("server-only", () => ({}));

const birth = (year: number, month: number, day: number, hour: number, gender: "male" | "female") => ({
  ...calculateSaju({ year, month, day, hour, minute: 0 }), gender,
});
const meanLove = (chart: ReturnType<typeof birth>, month: string) => {
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  let sum = 0;
  for (let day = 1; day <= days; day++) {
    const fortune = computeDailyFortune(chart, `${month}-${String(day).padStart(2, "0")}`);
    if (fortune.locked) throw Error("locked");
    sum += fortune.fields.love;
  }
  return sum / days;
};

it.each([
  [1995, 5, 5, 12, "female"], [1999, 7, 15, 14, "female"], [1988, 11, 2, 3, "male"], [2003, 2, 28, 22, "male"],
] as const)("%i-%i-%i 의 가까운 달은 2027-01~06 중 연애 점수 평균이 가장 높은 달이고 늘 같다", (year, month, day, hour, gender) => {
  const chart = birth(year, month, day, hour, gender);
  const months = ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"];
  const means = months.map(value => meanLove(chart, value));
  const expected = months[means.indexOf(Math.max(...means))];
  expect(nextChristmasMonth(chart)).toBe(expected);
  expect(nextChristmasMonth(chart)).toBe(expected);
});

it("시간을 몰라 풀이가 잠기면 달을 정하지 않는다", () => {
  const chart = birth(1995, 5, 5, 12, "female");
  const lockedChart = { ...chart, pillars: { ...chart.pillars, month: null } };
  expect(nextChristmasMonth(lockedChart)).toBeNull();
});

it("응답에 가까운 달과 내 원국을 더하고 점수는 그대로 둔다", () => {
  const chart = birth(1999, 7, 15, 14, "female");
  const natal = calculateChart({ instant: new Date(Date.UTC(1999, 6, 15, 5)), timeKnown: true, latitude: 37.5665, longitude: 126.978 });
  const result = computeChristmasResult(chart, natal, new Date("2026-12-01T00:00:00+09:00"));
  if (result.locked) throw Error("unexpected lock");
  expect(result.nextMonth).toBe(nextChristmasMonth(chart));
  expect(result.pillars).toEqual({ year: chart.pillars.year, month: chart.pillars.month, day: chart.pillars.day, hour: chart.pillars.hour });
  expect(result.fortune.evidence.dayPillar).toMatch(/^[갑을병정무기경신임계][자축인묘진사오미신유술해]$/);
});
