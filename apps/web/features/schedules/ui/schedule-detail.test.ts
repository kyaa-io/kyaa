import { describe, expect, it } from "vitest";
import { countdownText, schedulePhase } from "./schedule-detail";

describe("schedule detail time", () => {
  const item = { startsAt: "2026-12-06T11:30:00Z", endsAt: "2026-12-06T12:30:00Z" };
  it("moves from before to on air to ended at the schedule's own times", () => {
    expect(schedulePhase(item, Date.parse("2026-12-06T11:29:59Z"))).toBe("upcoming");
    expect(schedulePhase(item, Date.parse("2026-12-06T11:30:00Z"))).toBe("live");
    expect(schedulePhase(item, Date.parse("2026-12-06T12:30:00Z"))).toBe("ended");
  });
  it("counts days and hours until the last day, then the seconds", () => {
    expect(countdownText(2 * 86_400_000 + 4 * 3_600_000 + 59_000, "ko")).toBe("2일 4시간");
    expect(countdownText(86_400_000, "en")).toBe("1 day");
    expect(countdownText(3 * 3_600_000 + 12 * 60_000 + 45_000, "ko")).toBe("03:12:45");
    expect(countdownText(-5, "ko")).toBe("00:00:00");
  });
});
