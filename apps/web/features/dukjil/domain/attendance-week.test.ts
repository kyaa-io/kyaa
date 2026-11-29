import { describe, expect, it } from "vitest";
import { attendanceTitleKind, attendanceWeek } from "./attendance-week";

const numbers = { points: 2, bonus: 10, every: 7 };
const states = (input: Parameters<typeof attendanceWeek>[0]) => attendanceWeek(input).cells.map(cell => cell.state);

describe("attendanceTitleKind", () => {
  it("처음·이어가는 중·놓친 뒤 세 갈래로 나눈다", () => {
    expect(attendanceTitleKind(0, false, false)).toBe("first");
    expect(attendanceTitleKind(0, false, true)).toBe("recover");
    expect(attendanceTitleKind(3, false, false)).toBe("running");
    expect(attendanceTitleKind(3, false, true)).toBe("running");
    expect(attendanceTitleKind(1, true, true)).toBe("running");
  });
});

describe("attendanceWeek 칸 상태", () => {
  it("처음 오는 날: 오늘 칸 하나와 남은 칸 여섯(내일 칸 없음)", () => {
    expect(states({ streak: 0, checkedIn: false, nextBonusIn: 7, numbers })).toEqual(["today", "next", "next", "next", "next", "next", "next"]);
    expect(attendanceWeek({ streak: 0, checkedIn: false, nextBonusIn: 7, numbers }).tomorrow).toBeNull();
  });
  it("이어가는 중, 아직 안 찍음: 찍은 칸 뒤가 오늘", () => {
    expect(states({ streak: 3, checkedIn: false, nextBonusIn: 4, numbers })).toEqual(["done", "done", "done", "today", "next", "next", "next"]);
  });
  it("오늘 찍은 뒤: 다음 칸이 내일이고 받을 양을 준다", () => {
    const week = attendanceWeek({ streak: 1, checkedIn: true, nextBonusIn: null, numbers });
    expect(week.cells.map(cell => cell.state)).toEqual(["done", "tomorrow", "next", "next", "next", "next", "next"]);
    expect(week.tomorrow).toEqual({ day: 2, points: 2, bonus: false });
  });
  it("내일이 보너스 날이면 보너스를 더한 값을 준다", () => {
    const week = attendanceWeek({ streak: 6, checkedIn: true, nextBonusIn: null, numbers });
    expect(week.cells[6]).toEqual({ day: 7, state: "tomorrow", bonus: true });
    expect(week.tomorrow).toEqual({ day: 7, points: 12, bonus: true });
  });
  it("7칸을 모두 채운 날: 칸에는 내일이 없고 다음 주기 1일의 양만 말한다", () => {
    const week = attendanceWeek({ streak: 7, checkedIn: true, nextBonusIn: null, numbers });
    expect(week.cells.every(cell => cell.state === "done")).toBe(true);
    expect(week.tomorrow).toEqual({ day: 1, points: 2, bonus: false });
  });
  it("카탈로그에 숫자가 없으면 받을 양을 지어내지 않는다", () => {
    expect(attendanceWeek({ streak: 1, checkedIn: true, nextBonusIn: null, numbers: {} as typeof numbers }).tomorrow?.points).toBeUndefined();
  });
  it("놓친 사람(연속 0)은 오늘부터 1칸으로 다시 시작한다", () => {
    expect(states({ streak: 0, checkedIn: false, nextBonusIn: 7, numbers })[0]).toBe("today");
  });
});
