import "server-only";

import { computeDailyFortune } from "./index";

/** 좋은 날 찾기 목적 = 하루 운세의 분야 점수(fields) 중 다섯. 쉼(rest)은 찾을 날이 아니라 뺀다. */
export const GOOD_DAY_PURPOSES = ["love", "work", "money", "people", "fandom"] as const;
export type GoodDayPurpose = (typeof GOOD_DAY_PURPOSES)[number];

/** 내일부터 30일 안에서 3날(사용자 확인 전 임시 값, FEAT-CHEMI-GOODDAY-FINDER-1227 피드백 T1). */
export const GOOD_DAY_RANGE = 30;
export const GOOD_DAY_COUNT = 3;

type Chart = Parameters<typeof computeDailyFortune>[0];

const addDays = (day: string, offset: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);

/**
 * 목적 분야 점수가 높은 날 순서로 3날. 같으면 그날 총점이 높은 날, 그래도 같으면 이른 날.
 * 시간을 몰라 운세가 잠긴 사주(월·연주 없음)는 null — 계산할 수 없으면 차감하지 않는다.
 */
export function findGoodDays(chart: Chart, today: string, purpose: GoodDayPurpose) {
  const days = [];
  for (let offset = 1; offset <= GOOD_DAY_RANGE; offset++) {
    const day = addDays(today, offset);
    const fortune = computeDailyFortune(chart, day);
    if (fortune.locked) return null;
    days.push({ day, score: fortune.fields[purpose], total: fortune.score });
  }
  days.sort((a, b) => b.score - a.score || b.total - a.total || a.day.localeCompare(b.day));
  return {
    purpose,
    from: addDays(today, 1),
    to: addDays(today, GOOD_DAY_RANGE),
    days: days.slice(0, GOOD_DAY_COUNT),
  };
}
