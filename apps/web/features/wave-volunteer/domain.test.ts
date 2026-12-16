import { describe, expect, it } from "vitest";
import { opensWaveRoundOne } from "./domain";
import { waveRoundOneHref } from "@/features/fanpage/domain/wave-programs";
import { WAVE_SECTIONS, waveSectionHref } from "@/features/fanpage/ui/wave-navigation";

const queryOf = (href: string) => Object.fromEntries(new URL(href, "https://kyaa.io").searchParams);

describe("kyaa wave round routing", () => {
  it.each([{}, { locale: "en" }, { locale: "ko", utm_source: "kakao" }])("opens the public round hub for %j", query => expect(opensWaveRoundOne(query)).toBe(false));
  it.each([{ round: "1" }, { tab: "friends" }, { tab: "board", section: "media" }, { code: "ABCD2345" }, { friend: "token" }, { authIntent: "x" }, { month: "2026-10" }])("keeps the checked-in fan page for %j", query => expect(opensWaveRoundOne(query)).toBe(true));
  it.each([
    waveRoundOneHref("ko"), waveRoundOneHref("en", "#wave-missions"), waveRoundOneHref("ja", "#first-reaction"), waveRoundOneHref("ko", "#wave-home-cheer"),
    ...WAVE_SECTIONS.map(section => waveSectionHref(section, "ko")).filter(href => !href.includes("/programs/")),
  ])("links inside round 1 stay in round 1: %s", href => {
    expect(new URL(href, "https://kyaa.io").pathname).toBe("/kyaa-wave-fanpage");
    expect(opensWaveRoundOne(queryOf(href))).toBe(true);
  });
});
