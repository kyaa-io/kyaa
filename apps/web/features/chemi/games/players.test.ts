import { expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { pickPlayers, playersLine, readPlayers } from "./players";

it("picks today at 7 people, then this week at 7, then everyone so far, and hides zero (K-7ddb53)", () => {
  expect(pickPlayers({ today: 7, week: 30, total: 90 })).toEqual({ period: "today", count: 7 });
  expect(pickPlayers({ today: 6, week: 7, total: 90 })).toEqual({ period: "week", count: 7 });
  expect(pickPlayers({ today: 1, week: 6, total: 90 })).toEqual({ period: "all", count: 90 });
  expect(pickPlayers({ today: 0, week: 0, total: 1 })).toEqual({ period: "all", count: 1 });
  expect(pickPlayers({ today: 0, week: 0, total: 0 })).toBeNull();
  expect(pickPlayers(null)).toBeNull();
});

it("writes one line in every language and none for zero", () => {
  expect(playersLine("ko", { today: 12, week: 20, total: 90 })).toBe("오늘 12명 참여");
  expect(playersLine("ko", { today: 1, week: 3, total: 1234 })).toBe("지금까지 1,234명 참여");
  expect(playersLine("ko", { today: 0, week: 0, total: 0 })).toBeNull();
  for (const locale of APP_LOCALES) for (const players of [{ today: 9, week: 9, total: 9 }, { today: 0, week: 9, total: 9 }, { today: 0, week: 0, total: 9 }])
    expect(playersLine(locale, players)).toMatch(/9/);
});

it("reads the server answer and treats a missing today as zero", () => {
  expect(readPlayers({ today: 1, week: 2, total: 3 })).toEqual({ today: 1, week: 2, total: 3 });
  expect(readPlayers({ week: 2, total: 3 })).toEqual({ today: 0, week: 2, total: 3 });
  expect(readPlayers({ week: "2", total: 3 })).toBeNull();
  expect(readPlayers(null)).toBeNull();
});
