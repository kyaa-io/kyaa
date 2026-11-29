import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DaypartNote, openDayparts, useOpenDayparts } from "./daypart-note";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("judges today's day by the device's local hour and other days by the Korean date", () => {
  const at = (hour: number, minute = 0) => new Date(2026, 10, 29, hour, minute);
  const today = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(date);
  expect(openDayparts(at(4, 59), today(at(4, 59)))).toEqual({ morning: false, afternoon: false, night: false });
  expect(openDayparts(at(5), today(at(5)))).toEqual({ morning: true, afternoon: false, night: false });
  expect(openDayparts(at(10, 59), today(at(10, 59))).afternoon).toBe(false);
  expect(openDayparts(at(11), today(at(11))).afternoon).toBe(true);
  expect(openDayparts(at(17), today(at(17)))).toEqual({ morning: true, afternoon: true, night: true });
  expect(openDayparts(at(3), "2000-01-01")).toEqual({ morning: true, afternoon: true, night: true });
  expect(openDayparts(at(23), "2999-01-01")).toEqual({ morning: false, afternoon: false, night: false });
});

it("opens the afternoon note on its own once the clock passes 11:00", () => {
  vi.setSystemTime(new Date(2026, 10, 29, 10, 59, 40));
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const { result } = renderHook(() => useOpenDayparts(day));
  expect(result.current.afternoon).toBe(false);
  act(() => void vi.advanceTimersByTime(30_000));
  expect(result.current.afternoon).toBe(true);
  expect(result.current.night).toBe(false);
});

it("shows only the opening hour while closed and the text once open", () => {
  const { rerender } = render(<DaypartNote period="night" open={false} text="밤 한마디" />);
  expect(screen.getByText("17:00")).toBeVisible();
  expect(screen.queryByText("밤 한마디")).toBeNull();
  rerender(<DaypartNote period="night" open text="밤 한마디" />);
  expect(screen.getByText("밤 한마디")).toBeVisible();
  expect(screen.queryByText("17:00")).toBeNull();
});
