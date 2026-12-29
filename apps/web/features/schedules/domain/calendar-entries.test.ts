import { describe, expect, it } from "vitest";
import { combinedCalendarDays } from "./calendar-entries";
import type { Schedule } from "./participation";
import { allDayDates, allDayRange } from "./schedule-time";

const event = (date: string) => ({ id: `0000000${date.slice(-1)}-0000-4000-8000-000000000000`, slug: `live-${date}`, startsAt: `${date}T07:00:00+09:00`, effectiveStatus: "scheduled" as const, title: "정기 LIVE", celebrity: { name: "이퓨", image: "/x.webp" }, reservationState: null, hasBenefit: null });

describe("combinedCalendarDays", () => {
  it("shows past days as ended and later days as scheduled, by the KST clock", () => {
    const days = ["2026-11-06", "2026-11-08"].map(date => ({ date, events: [event(date)] }));
    const [past, next] = combinedCalendarDays({ month: "2026-11", timeZone: "Asia/Seoul", days }, [], [], new Map(), Date.parse("2026-11-07T15:00:00+09:00"));
    expect(past!.events[0]!.effectiveStatus).toBe("ended");
    expect(next!.events[0]!.effectiveStatus).toBe("scheduled");
  });

  it("puts an all-day, multi-day schedule on each date of its own time zone", () => {
    const days = ["2027-05-28", "2027-05-29", "2027-05-30", "2027-05-31", "2027-06-01"].map(date => ({ date, events: [] }));
    const schedule = { id: "a0000000-0000-4000-8000-000000000000", celebritySlug: "kpex", celebrityName: "KPEX", status: "scheduled", title: "KPEX 2027",
      startsAt: "2027-05-29T04:00:00Z", endsAt: "2027-06-01T04:00:00Z", timeZone: "America/New_York" } as unknown as Schedule;
    const result = combinedCalendarDays({ month: "2027-05", timeZone: "Asia/Seoul", days }, [schedule], [], new Map(), Date.parse("2026-12-29T00:00:00Z"));
    expect(result.map(day => day.events.length)).toEqual([0, 1, 1, 1, 0]);
    expect(allDayRange(result[1]!.events[0]!.allDay!, "ko")).toBe("5. 29.–31.");
    expect(allDayRange(result[1]!.events[0]!.allDay!, "en")).toBe("May 29\u2009–\u200931");
  });

  it("leaves timed and single-day events on their KST start date", () => {
    const zone = "America/New_York";
    expect(allDayDates("2027-05-29T04:00:00Z", "2027-05-30T04:00:00Z", zone)).toBeNull();
    expect(allDayDates("2027-05-29T14:00:00Z", "2027-05-31T22:00:00Z", zone)).toBeNull();
  });
});
