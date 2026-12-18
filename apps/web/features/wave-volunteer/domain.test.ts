import { describe, expect, it } from "vitest";
import { opensWaveApply, opensWaveParticipantSpace, volunteerInputSchema, waveMeetingRound } from "./domain";
import { waveRoundOneHref } from "@/features/fanpage/domain/wave-programs";
import { WAVE_SECTIONS, waveSectionHref } from "@/features/fanpage/ui/wave-navigation";
import { waveApplyHref, waveBrandHref, waveMeetingHref } from "./meetings";

const queryOf = (href: string) => Object.fromEntries(new URL(href, "https://kyaa.io").searchParams);

describe("kyaa wave routing", () => {
  it.each([{}, { locale: "en" }, { locale: "ko", utm_source: "kakao" }, { round: "1" }, { round: "2", step: "apply" }])("keeps the public pages for %j", query => expect(opensWaveParticipantSpace(query)).toBe(false));
  it.each([{ tab: "friends" }, { tab: "board", section: "media" }, { code: "ABCD2345" }, { friend: "token" }, { authIntent: "x" }, { month: "2026-10" }])("opens the participant space for %j", query => expect(opensWaveParticipantSpace(query)).toBe(true));
  it("names the meeting home a round query opens, and none for the brand address", () => {
    expect(waveMeetingRound({ round: "1" })).toBe(1);
    expect(waveMeetingRound({ round: "2" })).toBe(2);
    expect(waveMeetingRound({ round: "3" })).toBeNull();
    expect(waveMeetingRound({ locale: "ko" })).toBeNull();
  });
  it("opens the sign-up only on round 2", () => {
    expect(opensWaveApply({ round: "2", step: "apply" })).toBe(true);
    expect(opensWaveApply({ round: "1", step: "apply" })).toBe(false);
    expect(opensWaveApply({ round: "2" })).toBe(false);
  });
  it.each([
    waveRoundOneHref("ko"), waveRoundOneHref("en", "#wave-missions"), waveRoundOneHref("ja", "#first-reaction"), waveRoundOneHref("ko", "#wave-home-cheer"),
    ...WAVE_SECTIONS.map(section => waveSectionHref(section, "ko")).filter(href => !href.includes("/programs/")),
  ])("links inside the participant space stay in it: %s", href => {
    expect(new URL(href, "https://kyaa.io").pathname).toBe("/kyaa-wave-fanpage");
    expect(opensWaveParticipantSpace(queryOf(href))).toBe(true);
  });
  it("builds the public links from one place", () => {
    expect(waveBrandHref("ko")).toBe("/kyaa-wave-fanpage?locale=ko");
    expect(waveMeetingHref(1, "en")).toBe("/kyaa-wave-fanpage?round=1&locale=en");
    expect(opensWaveApply(queryOf(waveApplyHref("ko")))).toBe(true);
    expect(waveMeetingRound(queryOf(waveMeetingHref(2, "ko")))).toBe(2);
    expect(opensWaveParticipantSpace(queryOf(waveMeetingHref(1, "ko")))).toBe(false);
  });
});

describe("volunteer input", () => {
  const base = { idempotencyKey: "11111111-1111-4111-8111-111111111111", locale: "ko", name: "시험", phone: "010-1234-5678", email: "t@example.com", affiliation: "소속", consent: true };
  it("takes an amount only with a yes", () => {
    expect(volunteerInputSchema.safeParse({ ...base, sponsorIntent: true, sponsorAmount: 35000 }).success).toBe(true);
    expect(volunteerInputSchema.safeParse({ ...base, sponsorIntent: false, sponsorAmount: null }).success).toBe(true);
    expect(volunteerInputSchema.safeParse({ ...base, sponsorIntent: true, sponsorAmount: null }).success).toBe(false);
    expect(volunteerInputSchema.safeParse({ ...base, sponsorIntent: false, sponsorAmount: 100 }).success).toBe(false);
    expect(volunteerInputSchema.safeParse({ ...base, sponsorIntent: true, sponsorAmount: 0 }).success).toBe(false);
    expect(volunteerInputSchema.safeParse({ ...base, sponsorIntent: true, sponsorAmount: 100_000_001 }).success).toBe(false);
    expect(volunteerInputSchema.safeParse({ ...base, sponsorIntent: true, sponsorAmount: 1.5 }).success).toBe(false);
  });
});
