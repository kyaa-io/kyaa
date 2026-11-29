import { checkinDayPoints, isBonusDay, streakCells, type checkinNumbers } from "./dukjil-ui";

/**
 * 출석 7칸 카드의 규칙(팬페이지 출석 창·지갑 출석·모두 출석하기가 함께 쓴다).
 * 서버가 주는 값은 연속 일수와 오늘 출석 여부뿐이라, 하루 놓쳐 0으로 돌아간 사람과 처음 온 사람을 값만으로 가를 수 없다.
 * 그 구분(`missed`)은 호출하는 쪽이 이 사람의 지난 출석 기록으로 알려 준다.
 */
export type AttendanceTitleKind = "first" | "running" | "recover";
export type AttendanceCellState = "done" | "today" | "tomorrow" | "next";

/** 제목 세 갈래: 처음 · 이어가는 중(오늘 찍은 뒤 포함) · 지난 출석이 있는데 연속이 0으로 돌아가 오늘부터 다시 이어가는 사람. */
export function attendanceTitleKind(streak: number, checkedIn: boolean, missed: boolean): AttendanceTitleKind {
  if (checkedIn || streak > 0) return "running";
  return missed ? "recover" : "first";
}

export type AttendanceWeekCell = { day: number; state: AttendanceCellState; bonus: boolean };
export type AttendanceTomorrow = { day: number; points: number | undefined; bonus: boolean };

/**
 * 7칸의 상태. 찍은 칸 · 오늘 칸 · 내일 칸(오늘 찍은 뒤에만) · 남은 칸.
 * 내일 칸은 7칸이 모두 찍힌 날(내일이 다음 주기의 1일)에는 칸이 아니라 `tomorrow`의 day=1로만 말한다.
 */
export function attendanceWeek(input: { streak: number; checkedIn: boolean; nextBonusIn: number | null; numbers: ReturnType<typeof checkinNumbers> }) {
  const { streak, checkedIn, nextBonusIn, numbers } = input;
  const base = streakCells(streak, checkedIn, nextBonusIn);
  const tomorrowDay = checkedIn ? (base.filled % 7) + 1 : undefined;
  const cells: AttendanceWeekCell[] = Array.from({ length: 7 }, (_, index) => {
    const day = index + 1;
    const state: AttendanceCellState = index < base.filled ? "done" : index === base.todayIndex ? "today" : day === tomorrowDay && base.filled < 7 ? "tomorrow" : "next";
    return { day, state, bonus: isBonusDay(numbers, day) };
  });
  const tomorrow: AttendanceTomorrow | null = tomorrowDay === undefined ? null : { day: tomorrowDay, points: checkinDayPoints(numbers, tomorrowDay), bonus: isBonusDay(numbers, tomorrowDay) };
  return { filled: base.filled, todayIndex: base.todayIndex, bonusToday: base.bonusToday, cells, tomorrow };
}
