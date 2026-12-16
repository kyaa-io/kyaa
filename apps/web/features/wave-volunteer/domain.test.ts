import { describe, expect, it } from "vitest";
import { opensWaveRoundOne } from "./domain";

describe("kyaa wave round routing", () => {
  it.each([{}, { locale: "en" }, { locale: "ko", utm_source: "kakao" }])("opens the public round hub for %j", query => expect(opensWaveRoundOne(query)).toBe(false));
  it.each([{ round: "1" }, { tab: "friends" }, { tab: "board", section: "media" }, { code: "ABCD2345" }, { friend: "token" }, { authIntent: "x" }, { month: "2026-10" }])("keeps the checked-in fan page for %j", query => expect(opensWaveRoundOne(query)).toBe(true));
});
